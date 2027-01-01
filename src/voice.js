// Voice, using what Windows already has (nothing downloaded, nothing sent anywhere by this app).
//  - Read aloud: Windows' built-in speech voices (System.Speech), offline.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ps = (script, input) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  p.on('error', () => {});
  if (input != null) p.stdin.end(input, 'utf8'); else p.stdin.end();
  return p;
};

let speaker = null;
function plain(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' (code block) ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^#+\s*/gm, '').replace(/[*_>|]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 6000);
}
function speak(text, voice) {
  stopSpeaking();
  const t = plain(text); if (!t) return;
  const pick = voice ? `try { $s.SelectVoice('${String(voice).replace(/'/g, '')}') } catch {};` : '';
  speaker = ps(`Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ${pick} $s.Rate = 1; $s.Speak([Console]::In.ReadToEnd())`, t);
  const me = speaker; speaker.on('exit', () => { if (speaker === me) speaker = null; });
}
function stopSpeaking() { if (speaker) { try { speaker.kill(); } catch { /* gone */ } speaker = null; } }
const isSpeaking = () => !!speaker;

module.exports = { speak, stopSpeaking, isSpeaking, plain };
