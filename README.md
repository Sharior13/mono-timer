# Mono Timer

A black and white timer, stopwatch and clock for the desktop, built with Electron and plain JavaScript. The digits scale to fill the window, so it works as a small corner clock or a full screen display.

<!-- Image slot 1: the timer in its full view. Save a screenshot as docs/timer.png -->
![Timer in the full view](docs/timer.png)

## Features

- **Timer** with presets, a +1 min button, a progress line along the bottom edge, and an alarm that flips the whole window between black and white until you dismiss it.
- **Stopwatch** with centisecond precision and a lap list showing each split and total.
- **Clock** showing the time on your computer, with a 12 or 24 hour display, optional seconds and an optional date line.
- **Digit-by-digit editing:** click any digit on the timer to change it, or just type numbers.
- **Resizable:** the digits grow and shrink with the window.
- **Two ways to hide the interface:** hide the buttons, or show only the timer.
- **Black and white themes:** one click or the B key.
- **Keep on top:** pin the window above others. Pinning pauses during full screen and resumes after.
- **Remembers** your window size and position, mode, view, theme, clock options and last timer length.

<!-- Image slot 2: the stopwatch with a few laps. Save a screenshot as docs/stopwatch.png -->
![Stopwatch with laps](docs/stopwatch.png)

## Getting started

You need [Node.js](https://nodejs.org) installed.

```
npm install
npm start
```

The project pins Electron to `^33.0.0`. To use the newest version, run `npm i -D electron@latest`.

## Using it

### Setting the timer

- Click a digit to select it. Typing replaces it and moves to the next digit.
- Left and Right arrows move the selection, Up and Down change a digit by one, and Backspace zeroes it. Moving left past the minutes reveals the hours.
- With nothing selected, typed digits fill from the right like a microwave: `2 5 0 0` gives 25:00.
- Values that overflow carry over, so `00:90` becomes `01:30`.
- Enter or Space commits your edit and starts the timer. Esc cancels the edit.

### Clock

Open the Clock tab (or press C) to see the current time. Three options sit below the digits:

- **24-hour:** switch between 12 and 24 hour time. The first launch follows your system setting.
- **Seconds:** show or hide the seconds, which are drawn dimmer than the hours and minutes.
- **Date:** show or hide the date line under the time.

The clock keeps running in the background while a timer or stopwatch is counting, and the date line is hidden in timer only mode.

![Clock](docs/clock.png)

### Hiding the interface

- **Hide buttons (H):** removes the presets, buttons and laps. The header stays, and clicking the digits starts and pauses.
- **Timer only (F):** removes everything except the digits. Move the mouse to show a small pair of buttons in the top right for bringing the interface back or closing the window. Esc also exits.

<!-- Image slot 3: timer only mode, ideally in the white theme. Save a screenshot as docs/timer-only.png -->
![Timer only mode in the white theme](docs/timer-only.png)

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Start, pause, or dismiss the alarm |
| Enter | Start or pause (when no button is focused) |
| R | Reset |
| L | Record a lap (stopwatch) |
| T / S / C | Switch to timer / stopwatch / clock |
| H | Hide or show the buttons |
| F | Timer only mode |
| P | Keep on top |
| B | Switch between the black and white themes |
| F11 | Full screen |
| Esc | Dismiss the alarm, cancel a digit edit, exit full screen, or exit timer only mode (in that order) |
| Ctrl+W | Close the window |

## Window behavior

The window has no native title bar. The app draws its own minimize, full screen and close buttons, and you can drag the window by the header or by the digits. Resize from any edge. On some Linux window managers, frameless windows have no resize edges.

## Project layout

| File | Purpose |
| --- | --- |
| `main.js` | Creates the window, handles dragging, full screen, pinning and saved window bounds |
| `preload.js` | Safe bridge between the page and the main process |
| `index.html` | Page structure |
| `styles.css` | All styling and both themes |
| `theme.js` | Applies the saved theme before first paint |
| `renderer.js` | Timer, stopwatch, clock, editing, keyboard shortcuts and rendering |

## Customizing

Every color comes from two variables, `--bg` and `--fg`, at the top of `styles.css`. The white theme is the same design with those two values swapped, so a new theme is a few lines.

## Where settings are stored

Mode, view, theme, pin state, clock options and the last timer length are kept in the page's local storage. Window size and position are saved to `window-state.json` in Electron's user data folder.
