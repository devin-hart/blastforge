-- BlastForge copy
-- Copies the active/selected MIDI item in REAPER to the clipboard in BLASTFORGE-MIDI 1
-- format so you can paste it directly into https://drums.dirthaven.net.
--
-- Needs the SWS extension (https://www.sws-extension.org) to write the clipboard.
-- Install: Actions > Show action list > New action > Load ReaScript... > pick this file.
-- Load it in BOTH the "Main" and "MIDI Editor" sections (switch with the Section dropdown at the
-- top of the action list) and bind the same shortcut in each, or the key only works in one place.
-- Then in BlastForge press Ctrl+V: the clip is added after the selected bar.
--
-- Copies the selected notes when the MIDI Editor has a selection, else the whole item. Tempo and
-- time signature are read at the start of the item.

local TITLE = "BlastForge copy"
local HEADER = "BLASTFORGE-MIDI 1"
local PPQ = 480

local function alert(msg)
  reaper.ShowMessageBox(msg, TITLE, 0)
end

-- ---------- clipboard (SWS + Linux fallback) ----------
local function write_clipboard(text)
  if reaper.CF_SetClipboard then
    reaper.CF_SetClipboard(text)
    return true
  end
  local cmd = os.getenv("WAYLAND_DISPLAY") and "wl-copy" or "xclip -selection clipboard"
  local pipe = io.popen(cmd, "w")
  if pipe then
    pipe:write(text)
    pipe:close()
    return true
  end
  return false
end

-- ---------- base64 encode ----------
local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

local function b64encode(data)
  local out = {}
  local len = #data
  for i = 1, len, 3 do
    local a = data:byte(i)
    local b = data:byte(i + 1)
    local c = data:byte(i + 2)
    local v = (a << 16) | ((b or 0) << 8) | (c or 0)
    out[#out + 1] = B64:sub(((v >> 18) & 63) + 1, ((v >> 18) & 63) + 1)
    out[#out + 1] = B64:sub(((v >> 12) & 63) + 1, ((v >> 12) & 63) + 1)
    out[#out + 1] = b and B64:sub(((v >> 6) & 63) + 1, ((v >> 6) & 63) + 1) or "="
    out[#out + 1] = c and B64:sub((v & 63) + 1, (v & 63) + 1) or "="
  end
  return table.concat(out)
end

-- ---------- SMF binary helpers ----------
local function u16be(n)
  return string.char((n >> 8) & 255, n & 255)
end

local function u32be(n)
  return string.char((n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255)
end

local function vlq(n)
  if n < 0 then n = 0 end
  local bytes = { n & 0x7F }
  n = n >> 7
  while n > 0 do
    table.insert(bytes, 1, (n & 0x7F) | 0x80)
    n = n >> 7
  end
  local chars = {}
  for i = 1, #bytes do chars[i] = string.char(bytes[i]) end
  return table.concat(chars)
end

-- ---------- resolve take (MIDI Editor first, then Arrange selection) ----------
local function get_target_take()
  local hwnd = reaper.MIDIEditor_GetActive()
  if hwnd then
    local take = reaper.MIDIEditor_GetTake(hwnd)
    if take and reaper.TakeIsMIDI(take) then
      return take, true
    end
  end
  local item = reaper.GetSelectedMediaItem(0, 0)
  if item then
    local take = reaper.GetActiveTake(item)
    if take and reaper.TakeIsMIDI(take) then
      return take, false
    end
  end
  return nil, false
end

-- ---------- main ----------
local function main()
  local take, in_editor = get_target_take()
  if not take then
    return alert("Select a MIDI item or open one in the MIDI Editor first.")
  end

  local item = reaper.GetMediaItemTake_Item(take)
  local item_pos = reaper.GetMediaItemInfo_Value(item, "D_POSITION")
  local item_start_qn = reaper.TimeMap2_timeToQN(0, item_pos)
  -- Tempo and meter in force where the item starts (not the project default).
  local ts_num, ts_den, bpm = reaper.TimeMap_GetTimeSigAtTime(0, item_pos)
  local _, take_name = reaper.GetSetMediaItemTakeInfo_String(take, "P_NAME", "", false)
  if not take_name or take_name == "" then take_name = "Reaper Clip" end

  local _, note_count = reaper.MIDI_CountEvts(take)
  local has_sel = in_editor and (reaper.MIDI_EnumSelNotes(take, -1) ~= -1)

  local raw = {}
  local min_tick = nil

  for i = 0, note_count - 1 do
    local _, selected, muted, startppq, endppq, chan, pitch, vel = reaper.MIDI_GetNote(take, i)
    if not muted and (not has_sel or selected) then
      local s_qn = reaper.MIDI_GetProjQNFromPPQPos(take, startppq) - item_start_qn
      local e_qn = reaper.MIDI_GetProjQNFromPPQPos(take, endppq) - item_start_qn
      local s_tick = math.floor((s_qn * PPQ) + 0.5)
      local e_tick = math.max(s_tick + 1, math.floor((e_qn * PPQ) + 0.5))
      if not min_tick or s_tick < min_tick then min_tick = s_tick end
      raw[#raw + 1] = { s = s_tick, e = e_tick, ch = chan & 0x0F, p = pitch & 0x7F, v = vel & 0x7F }
    end
  end

  if #raw == 0 then
    return alert("No unmuted MIDI notes found to copy.")
  end

  -- Only shift to tick 0 if copying a partial selection inside the MIDI Editor
  local offset = has_sel and (min_tick or 0) or 0

  -- Build flat event list (note-on = 1, note-off = 0 so note-offs sort first on ties)
  local events = {}
  for _, n in ipairs(raw) do
    local t0 = math.max(0, n.s - offset)
    local t1 = math.max(t0 + 1, n.e - offset)
    events[#events + 1] = { tick = t0, kind = 1, status = 0x90 | n.ch, d1 = n.p, d2 = n.v }
    events[#events + 1] = { tick = t1, kind = 0, status = 0x80 | n.ch, d1 = n.p, d2 = 0 }
  end

  table.sort(events, function(a, b)
    if a.tick ~= b.tick then return a.tick < b.tick end
    if a.kind ~= b.kind then return a.kind < b.kind end
    return a.d1 < b.d1
  end)

  -- Tempo meta-event (FF 51 03 tt tt tt)
  if not bpm or bpm <= 0 then bpm = 120 end
  local us_per_qn = math.floor((60000000 / bpm) + 0.5)
  local tempo_ev = vlq(0) .. string.char(
    0xFF, 0x51, 0x03,
    (us_per_qn >> 16) & 255,
    (us_per_qn >> 8) & 255,
    us_per_qn & 255
  )

  -- Time signature meta-event (FF 58 04 nn dd cc bb); dd is the power of two of the denominator.
  local den_pow = 0
  local den = (ts_den and ts_den > 0) and ts_den or 4
  while (1 << den_pow) < den do den_pow = den_pow + 1 end
  local ts_ev = vlq(0) .. string.char(0xFF, 0x58, 0x04, (ts_num and ts_num > 0) and ts_num or 4, den_pow, 24, 8)

  local track_chunks = { tempo_ev, ts_ev }
  local last_tick = 0
  for _, ev in ipairs(events) do
    local delta = ev.tick - last_tick
    last_tick = ev.tick
    track_chunks[#track_chunks + 1] = vlq(delta) .. string.char(ev.status, ev.d1, ev.d2)
  end
  -- End of track (FF 2F 00)
  track_chunks[#track_chunks + 1] = vlq(0) .. string.char(0xFF, 0x2F, 0x00)

  local trk_body = table.concat(track_chunks)
  local smf = "MThd" .. u32be(6) .. u16be(0) .. u16be(1) .. u16be(PPQ)
           .. "MTrk" .. u32be(#trk_body) .. trk_body

  local payload = HEADER .. "\n" .. take_name .. "\n" .. b64encode(smf)

  if not write_clipboard(payload) then
    return alert("Couldn't write to the clipboard. Install the SWS extension or xclip/wl-copy.")
  end

  reaper.Help_Set(string.format("Copied %d MIDI notes to clipboard for BlastForge.", #raw), false)
end

main()