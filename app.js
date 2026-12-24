'use strict';

import $ from './hlp-dom.js';

// Keep references to the controls and fields used throughout the app.
const startButton    = $('start');
const status         = $('status');
const preset         = $('preset');
const minutesInput   = $('minutes');
const secondsInput   = $('seconds');
const incrementInput = $('increment');
const settings       = $('settings');
const settingsToggle = $('settings-toggle');
const error          = $('error');

const players = [0, 1].map(index => ({
   button: $(`player-${index}`),
   time:   $(`time-${index}`),
   moves:  $(`moves-${index}`),
   turn:   $(`turn-${index}`),
   bar:    $(`bar-${index}`),
}));

// Store clock durations and timestamps in milliseconds.
let initial_ms            = 300000;
let increment_per_move_ms = 0;
let remaining_ms          = [initial_ms, initial_ms];
let moves                 = [0, 0];
let active_player         =  0;
let expired_player        =  null;
let running               =  false;
let game_started          =  false; // Allow Black to start with the plunger only in a fresh game.
let lastTick_ms           =  0;
let wakeLock              =  null;
let audio                 =  null;

function updateTime() {
// Use elapsed wall-clock time so background throttling cannot give time back.
   if (!running) return;
   const now_ms = Date.now();
   remaining_ms[active_player] = Math.max(0, remaining_ms[active_player] - Math.max(0, now_ms - lastTick_ms));
   lastTick_ms = now_ms;

   if (remaining_ms[active_player] === 0) {
      running        = false;
      expired_player = active_player;
      releaseWakeLock();
      ringBell();
   }
}

function formatTime(time_ms) {
// Convert milliseconds to whole display seconds.
   const seconds = Math.ceil(time_ms / 1000);
   return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function render() {
// Keep the clock faces, bars and controls in sync with the game state.
   players.forEach((player, index) => {
      player.time.textContent  = formatTime(remaining_ms[index]);
      player.moves.textContent = `${moves[index]} ${moves[index] === 1 ? 'move' : 'moves'}`;
      player.turn.textContent  = running && active_player === index ? '· YOUR TURN' : '';
      player.bar.style.width   = `${Math.min(100, remaining_ms[index] / initial_ms * 100)}%`;

      player.button.classList.toggle('active' , running && active_player === index);
      player.button.classList.toggle('expired', expired_player === index);
   });

   startButton.textContent = running ? 'Pause' : game_started ? 'Resume' : 'Start game';
   startButton.disabled    = expired_player !== null;
   status.textContent      = expired_player !== null ? `${expired_player === 0 ? 'White' : 'Black'} ran out of time` :
      running ? `${active_player === 0 ? 'White' : 'Black'} to move` :
      game_started ? 'Game paused' : '';
}

function prepareAudio() {
// Audio is unlocked by a player gesture; the visual alert works without it.
   try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
   }
   catch (_) {
      audio = null;
   }
}

function ringBell() {
   if (!audio || audio.state !== 'running') return;
   const oscillator = audio.createOscillator();
   const volume     = audio.createGain();

   oscillator.type = 'sine';
   oscillator.frequency.value = 880;
   volume.gain.setValueAtTime(0.3, audio.currentTime);
   volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 1.5);
   oscillator.connect(volume);
   volume.connect(audio.destination);
   oscillator.start();
   oscillator.stop(audio.currentTime + 1.5);
}

async function keepAwake() {
// Request a screen wake lock while playing when the browser supports it.
   if (!running || !('wakeLock' in navigator) || document.hidden) return;
   try {
      const lock = await navigator.wakeLock.request('screen');
      if (running && !document.hidden) wakeLock = lock;
      else lock.release();
   }
   catch (_) {}
}

function releaseWakeLock() {
   if (wakeLock) {
      wakeLock.release();
      wakeLock = null;
   }
}

function resetGame() {
// Restore both players' starting time.
   running        = false;
   game_started   = false;
   remaining_ms   = [initial_ms, initial_ms];
   moves          = [0, 0];
   active_player  = 0;
   expired_player = null;

   releaseWakeLock();
   render();
}

players.forEach((player, index) => {
// Black can start a fresh game; otherwise only the active player can move.

   $.onClick(player.button)(() => {
      if (!game_started && !running && expired_player === null && index === 1) {
         startButton.click();
         return;
      }

      if (!running || active_player !== index) return;

      updateTime();

      if (running) {
         remaining_ms[index] += increment_per_move_ms;
         moves[index]++;
         active_player = 1 - index;
      }
      render();
   });
});

$.onClick(startButton)(() => {
// Start, pause, or reset the clock using the controls.
   if (expired_player !== null) return;
   prepareAudio();
   if (running) {
      updateTime();
      running = false;
      releaseWakeLock();
   }
   else {
      running = true;
      game_started = true;
      lastTick_ms = Date.now();
      keepAwake();
   }
   render();
});
$.onClick($('reset'))(resetGame);

// Presets populate editable values; applying them starts a fresh game.
$.on('change', preset)(event => {
   if (event.target.value === 'custom') return;
   const [seconds, bonus] = event.target.value.split(',').map(Number);
   minutesInput.value   = Math.floor(seconds / 60);
   secondsInput.value   = seconds % 60;
   incrementInput.value = bonus;
});

[minutesInput, secondsInput, incrementInput].forEach(field => {
   $.on('input', field)(() => { preset.value = 'custom'; });
});

$.onClick(settingsToggle)(() => {
   settings.hidden = !settings.hidden;
   settingsToggle.setAttribute('aria-expanded', String(!settings.hidden));
});

$.onClick($('apply'))(() => {
   const fields = [minutesInput, secondsInput, incrementInput];
   const values = fields.map(field => Number(field.value));
   if (fields.some(field => !field.value || !field.checkValidity()) || values[0] * 60 + values[1] <= 0) {
      error.textContent = 'Enter a valid starting time greater than zero and a valid increment.';
      return;
   }
   error.textContent = '';
   initial_ms = (values[0] * 60 + values[1]) * 1000;
   increment_per_move_ms = values[2] * 1000;
   $('board').classList.toggle('opposite', $('opposite').checked);
   settings.hidden = true;
   settingsToggle.setAttribute('aria-expanded', 'false');
   resetGame();
});

$.on('visibilitychange', document)(() => {
// Refresh immediately after returning from a backgrounded page.

   if (!document.hidden) {
      updateTime();
      render();
      keepAwake();
   }
});

setInterval(() => {
   if (running) {
      updateTime();
      render();
   }
}, 100);

