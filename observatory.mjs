import { SYMBOLS } from './gestures.mjs';

const $ = id => document.getElementById(id);
const CLUES = [
  { location: 'Star chart', label: 'peace', numeral: 'I' },
  { location: 'Orrery dial', label: 'like', numeral: 'II' },
  { location: 'Door in the echo room', label: 'fist', numeral: 'III' },
];

const PUZZLES = {
  mural: {
    number: 1,
    title: 'The faded star chart',
    prompt: 'The chart is nearly blank. A handprint with all five fingers spread is etched into its frame.',
    done: 'The first symbol glows on the chart. Look for the second on the orrery.',
    hint: 'Face an open palm toward the camera, press 3, or select Open palm.',
  },
  orrery: {
    number: 2,
    title: 'The spinning orrery',
    prompt: 'A brass ring spins too quickly to read. A closed-hand engraving marks the brake.',
    done: 'The ring is still. Its second symbol is recorded in your journal.',
    hint: 'Make a fist, press 4, or select Fist to stop the ring.',
  },
  door: {
    number: 3,
    title: 'The vault door',
    prompt: 'Three slots surround the lock. The inscription reads, “Two fingers part the present from its echo.”',
    done: 'The lock is listening. Enter the three symbols in the order marked in your journal.',
    hint: 'Use Two fingers to enter the echo room and reveal the third clue. Then enter I, II, and III in order.',
  },
};

export function createObservatory() {
  let focus;
  let clues;
  let sequence;
  let echo;
  let escaped;
  let showHint;
  const hotspots = [...$('hotspots').querySelectorAll('[data-puzzle]')];

  function feedback(message) {
    $('game-feedback').textContent = message;
  }

  function available(puzzle) {
    return puzzle === 'mural' || (puzzle === 'orrery' && clues[0]) ||
      (puzzle === 'door' && clues[0] && clues[1]);
  }

  function render() {
    const puzzle = PUZZLES[focus];
    const solved = clues[puzzle.number - 1];
    const lockOpenForEntry = focus === 'door' && echo && !escaped;
    $('room').classList.toggle('echo', echo);
    $('room').classList.toggle('revealed', clues[0]);
    $('room').classList.toggle('frozen', clues[1]);
    $('room-phase').textContent = echo ? 'Echo room' : 'Present room';
    $('room-progress').textContent = (Number(clues[0]) + Number(clues[1]) + Number(escaped)) + ' / 3 puzzles';
    $('room-ending').hidden = !escaped;
    $('hotspots').hidden = escaped;

    for (const button of hotspots) {
      const name = button.dataset.puzzle;
      button.setAttribute('aria-pressed', name === focus);
      button.dataset.solved = String(name === 'door' ? escaped : clues[PUZZLES[name].number - 1]);
    }
    $('puzzle-number').textContent = escaped ? 'ESCAPED' : 'PUZZLE ' + puzzle.number + ' / 3';
    $('puzzle-title').textContent = escaped ? 'All three seals released' : puzzle.title;
    $('puzzle-description').textContent = escaped ? 'You solved the chart, the orrery, and the vault lock.' :
      solved && (focus !== 'door' || echo) ? puzzle.done : puzzle.prompt;
    $('hint-toggle').hidden = escaped;
    $('hint-toggle').textContent = showHint ? 'Hide hint' : 'Show hint';
    $('hint-toggle').setAttribute('aria-expanded', showHint);
    $('puzzle-hint').hidden = escaped || !showHint;
    $('puzzle-hint').textContent = puzzle.hint;

    $('sequence').hidden = !lockOpenForEntry;
    $('clear-sequence').hidden = !lockOpenForEntry || sequence.length === 0;
    $('sequence').replaceChildren(...CLUES.map((_, index) => {
      const slot = document.createElement('span');
      const symbol = SYMBOLS[sequence[index]];
      slot.textContent = symbol?.icon ?? '·';
      slot.setAttribute('aria-label', symbol?.name ?? 'Empty slot');
      return slot;
    }));
    $('journal').replaceChildren(...CLUES.map(({ location, label, numeral }, index) => {
      const item = document.createElement('li');
      item.dataset.found = String(clues[index]);
      const icon = document.createElement('strong');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = clues[index] ? SYMBOLS[label].icon : '○';
      const detail = document.createElement('span');
      detail.textContent = clues[index] ? numeral + ' · ' + SYMBOLS[label].name + ' · ' + location : location;
      item.append(icon, detail);
      return item;
    }));
    $('clue-count').textContent = clues.filter(Boolean).length + ' found';

    for (const button of $('game-gestures').querySelectorAll('[data-label]')) {
      button.querySelector('small').textContent = lockOpenForEntry ? 'Enter lock symbol' : SYMBOLS[button.dataset.label].game;
      button.disabled = escaped;
    }
  }

  function select(puzzle, announce = true) {
    if (!available(puzzle)) {
      feedback(puzzle === 'orrery' ? 'Reveal the star chart before inspecting the orrery.' : 'Find the star chart and orrery clues before trying the vault.');
      return;
    }
    if (focus !== puzzle) {
      sequence = [];
      showHint = false;
    }
    focus = puzzle;
    render();
    if (announce) feedback('Inspecting ' + PUZZLES[focus].title.toLowerCase() + '.');
  }

  function action(label) {
    if (escaped) return;
    const name = SYMBOLS[label].name;
    if (focus === 'door' && echo) {
      sequence.push(label);
      if (sequence.length < CLUES.length) {
        feedback(name + ' registered. ' + sequence.length + ' of 3 symbols entered.');
      } else {
        const symbols = sequence.map(entry => SYMBOLS[entry].name).join(' → ');
        escaped = sequence.every((entry, index) => entry === CLUES[index].label);
        feedback(escaped ? 'Unlocked with ' + symbols + '.' : symbols + ' registered. The order was wrong. Check your journal and try again.');
        sequence = [];
      }
      render();
      return;
    }

    if (label === 'palm' && focus === 'mural' && !clues[0]) {
      clues[0] = true;
      select('orrery', false);
      feedback('Open palm revealed clue I. The orrery is now selected.');
    } else if (label === 'fist' && focus === 'orrery' && !clues[1]) {
      clues[1] = true;
      select('door', false);
      feedback('Fist froze the orrery and revealed clue II. The vault door is now selected.');
    } else if (label === 'peace' && focus === 'door') {
      echo = true;
      clues[2] = true;
      render();
      feedback('Two fingers opened the echo room. Clue III is visible, and the lock is ready.');
    } else {
      feedback(name + ' registered. Nothing changed at ' + PUZZLES[focus].title.toLowerCase() + '.');
    }
  }

  function reset() {
    focus = 'mural';
    clues = [false, false, false];
    sequence = [];
    echo = false;
    escaped = false;
    showHint = false;
    render();
    feedback('The star chart is selected. Inspect its frame for a clue.');
  }

  for (const button of hotspots) {
    button.onclick = () => {
      const puzzle = button.dataset.puzzle;
      if (puzzle === 'door' && focus === 'door' && echo) {
        echo = false;
        sequence = [];
        showHint = false;
        render();
        feedback('Returned to the present room. Use Two fingers to open the echo again.');
      } else {
        select(puzzle);
      }
    };
  }
  $('hint-toggle').onclick = () => {
    showHint = !showHint;
    render();
  };
  $('clear-sequence').onclick = () => {
    sequence = [];
    render();
    feedback('Lock entry cleared.');
  };
  $('reset-game').onclick = reset;
  reset();
  return { action };
}
