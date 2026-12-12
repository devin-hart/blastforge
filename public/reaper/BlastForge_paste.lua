-- BlastForge paste
-- Inserts the clip copied with [copy for Reaper] on https://drums.dirthaven.net
-- as a MIDI item at the edit cursor on the selected track.
--
-- Needs the SWS extension (https://www.sws-extension.org) to read the clipboard.
-- Install: Actions > Show action list > New action > Load ReaScript... > pick this file.
-- Then bind a shortcut (e.g. Ctrl+Shift+V) in the action list.
--
-- The clip is also saved as a .mid in the project's media folder, named after the song.

local TITLE = "BlastForge paste"
local MAGIC = "BLASTFORGE%-MIDI"
local VERSION = 1

local function alert(msg)
  reaper.ShowMessageBox(msg, TITLE, 0)
end

-- ---------- clipboard (SWS) ----------
local function read_clipboard()
  if not reaper.CF_GetClipboard then return nil end
  local ok, text = pcall(reaper.CF_GetClipboard)
  if ok and type(text) == "string" then return text end
  ok, text = pcall(reaper.CF_GetClipboard, "") -- older SWS signature
  if ok and type(text) == "string" then return text end
  return nil
end

-- ---------- base64 ----------
local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local DEC = {}
for i = 1, #B64 do DEC[B64:byte(i)] = i - 1 end
local PAD = string.byte("=")

local function b64decode(s)
  s = s:gsub("[^%w%+/=]", "")
  if #s % 4 ~= 0 then return nil end
  local out, n = {}, 0
  for i = 1, #s, 4 do
    local a, b, c, d = s:byte(i, i + 3)
    local va, vb = DEC[a], DEC[b]
    if va == nil or vb == nil then return nil end
    local vc = (c ~= PAD) and DEC[c] or nil
    local vd = (d ~= PAD) and DEC[d] or nil
    local v = (va << 18) | (vb << 12) | ((vc or 0) << 6) | (vd or 0)
    n = n + 1; out[n] = string.char((v >> 16) & 255)
    if vc then n = n + 1; out[n] = string.char((v >> 8) & 255) end
    if vd then n = n + 1; out[n] = string.char(v & 255) end
  end
  return table.concat(out)
end

-- ---------- main ----------
local function main()
  if not reaper.CF_GetClipboard then
    return alert("This script needs the SWS extension to read the clipboard.\n\n"
      .. "Install it from sws-extension.org, restart REAPER, and run the script again.")
  end

  local track = reaper.GetSelectedTrack(0, 0)
  if not track then
    return alert("Select the track to paste the drums onto, then run the script again.")
  end

  local text = read_clipboard()
  if not text or text == "" then
    return alert("The clipboard is empty (or SWS couldn't read it).\n\n"
      .. "In BlastForge, click [copy for Reaper] first.")
  end

  text = text:gsub("\r", "")
  local first, title, body = text:match("^%s*([^\n]*)\n([^\n]*)\n(.*)$")
  local version = first and first:match("^" .. MAGIC .. " (%d+)")
  if not version then
    return alert("The clipboard doesn't hold a BlastForge clip.\n\n"
      .. "In BlastForge, click [copy for Reaper], then run this script.")
  end
  if tonumber(version) ~= VERSION then
    return alert("This clip was made by a newer BlastForge (clip version " .. version .. ").\n\n"
      .. "Download the latest BlastForge_paste.lua from drums.dirthaven.net/reaper/BlastForge_paste.lua.")
  end

  local bytes = b64decode(body)
  if not bytes or bytes:sub(1, 4) ~= "MThd" then
    return alert("The BlastForge clip on the clipboard is damaged. Copy it again.")
  end

  -- Save next to the project's media so the item keeps working if REAPER references the file.
  local dir = reaper.GetProjectPath("")
  reaper.RecursiveCreateDirectory(dir, 0)
  local name = (title or ""):gsub("[^%w%-_ ]", ""):gsub("%s+", "_")
  if name == "" then name = "BlastForge" end
  local path = dir .. "/" .. name .. "_" .. os.date("%Y%m%d-%H%M%S") .. ".mid"
  local f, err = io.open(path, "wb")
  if not f then
    return alert("Couldn't write the MIDI file:\n" .. path .. "\n\n" .. tostring(err))
  end
  f:write(bytes)
  f:close()

  local before = reaper.CountTrackMediaItems(track)
  reaper.Undo_BeginBlock()
  reaper.PreventUIRefresh(1)
  reaper.SetOnlyTrackSelected(track)
  reaper.Main_OnCommand(40914, 0) -- Track: Set first selected track as last touched track
  reaper.InsertMedia(path, 0)     -- 0 = add to current track at the edit cursor
  reaper.PreventUIRefresh(-1)
  reaper.Undo_EndBlock("Paste BlastForge clip", -1)
  reaper.UpdateArrange()

  if reaper.CountTrackMediaItems(track) <= before then
    alert("REAPER didn't insert the clip on the selected track.\n\n"
      .. "The MIDI file was saved here, you can drag it in by hand:\n" .. path)
  end
end

main()
