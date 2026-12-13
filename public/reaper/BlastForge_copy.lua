-- BlastForge copy
-- Copies the active/selected MIDI item in REAPER to the clipboard in BLASTFORGE-MIDI 1
-- format so you can paste it directly into https://drums.dirthaven.net.
--
-- Needs the SWS extension (https://www.sws-extension.org) to write the clipboard.
-- Install: Actions > Show action list > New action > Load ReaScript... > pick this file, and give
-- it a shortcut. Then select MIDI items in the arrange view, run it, and press Ctrl+V in BlastForge:
-- the clip is added after the selected bar.
--
-- Arrange view (Main section): copies every selected MIDI item as one clip, from the start of the
-- earliest one. Tempo and time signature are read there. Open MIDI editors are ignored.
-- Optional: also load it in the "MIDI Editor" section to copy from inside the editor (its selected
-- notes, or the whole item when none are selected).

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

-- ---------- what to copy ----------
-- Run from the arrange view (Main section): every selected MIDI item, as one clip starting at the
-- earliest of them. An open MIDI editor is ignored. Run from the MIDI editor's own section: that
-- editor's item, or just its selected notes if any are selected.
local MIDI_EDITOR_SECTION = 32060

local function sources()
  local _, _, section = reaper.get_action_context()
  if section == MIDI_EDITOR_SECTION then
    local hwnd = reaper.MIDIEditor_GetActive()
    local take = hwnd and reaper.MIDIEditor_GetTake(hwnd)
    if take and reaper.TakeIsMIDI(take) then
      return { take }, true
    end
    return {}, true
  end
  local takes = {}
  for i = 0, reaper.CountSelectedMediaItems(0) - 1 do
    local take = reaper.GetActiveTake(reaper.GetSelectedMediaItem(0, i))
    if take and reaper.TakeIsMIDI(take) then takes[#takes + 1] = take end
  end
  return takes, false
end

-- ---------- main ----------
local function main()
  local takes, in_editor = sources()
  if #takes == 0 then
    return alert(in_editor and "Open a MIDI item in the MIDI editor first."
      or "Select one or more MIDI items first.")
  end

  -- The clip starts where the earliest item starts; tempo and meter are read there.
  local clip_pos = math.huge
  for _, take in ipairs(takes) do
    clip_pos = math.min(clip_pos, reaper.GetMediaItemInfo_Value(reaper.GetMediaItemTake_Item(take), "D_POSITION"))
  end
  local clip_start_qn = reaper.TimeMap2_timeToQN(0, clip_pos)
  local ts_num, ts_den, bpm = reaper.TimeMap_GetTimeSigAtTime(0, clip_pos)
  local _, take_name = reaper.GetSetMediaItemTakeInfo_String(takes[1], "P_NAME", "", false)
  if not take_name or take_name == "" then take_name = "Reaper Clip" end

  local has_sel = in_editor and (reaper.MIDI_EnumSelNotes(takes[1], -1) ~= -1)

  local raw = {}
  local min_tick = nil

  for _, take in ipairs(takes) do
    local item = reaper.GetMediaItemTake_Item(take)
    local pos = reaper.GetMediaItemInfo_Value(item, "D_POSITION")
    -- Only notes you can see: trimmed-off notes before or after the item's edges are skipped.
    local item_start_qn = reaper.TimeMap2_timeToQN(0, pos)
    local item_end_qn = reaper.TimeMap2_timeToQN(0, pos + reaper.GetMediaItemInfo_Value(item, "D_LENGTH"))
    local _, note_count = reaper.MIDI_CountEvts(take)
    for i = 0, note_count - 1 do
      local _, selected, muted, startppq, endppq, chan, pitch, vel = reaper.MIDI_GetNote(take, i)
      local s_abs = reaper.MIDI_GetProjQNFromPPQPos(take, startppq)
      if not muted and (not has_sel or selected) and s_abs >= item_start_qn - 1e-9 and s_abs < item_end_qn - 1e-9 then
        local e_abs = math.min(reaper.MIDI_GetProjQNFromPPQPos(take, endppq), item_end_qn)
        local s_tick = math.floor(((s_abs - clip_start_qn) * PPQ) + 0.5)
        local e_tick = math.max(s_tick + 1, math.floor(((e_abs - clip_start_qn) * PPQ) + 0.5))
        if not min_tick or s_tick < min_tick then min_tick = s_tick end
        raw[#raw + 1] = { s = s_tick, e = e_tick, ch = chan & 0x0F, p = pitch & 0x7F, v = vel & 0x7F }
      end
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