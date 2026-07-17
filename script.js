const STORAGE_KEY = 'shashka-game-state';
const boardElement = document.getElementById('board');
const statusText = document.getElementById('statusText');
const timerText = document.getElementById('timerText');
const resetButton = document.getElementById('resetButton');
const activePlayerChip = document.getElementById('activePlayerChip');
const blackCountText = document.getElementById('blackCount');
const whiteCountText = document.getElementById('whiteCount');
const lastMoveText = document.getElementById('lastMoveText');

const directions = {
  black: [ [-1, -1], [-1, 1] ],
  white: [ [1, -1], [1, 1] ],
};

let state = null;
let selected = null;
let possibleMoves = [];
let timerInterval = null;

function createInitialBoard() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      if ((row + col) % 2 === 1) {
        board[row][col] = { player: 'white', king: false };
      }
    }
  }
  for (let row = 5; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      if ((row + col) % 2 === 1) {
        board[row][col] = { player: 'black', king: false };
      }
    }
  }
  return board;
}

function saveState() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved);
    if (!parsed.board || !parsed.turn || typeof parsed.startTime !== 'number') return null;
    return parsed;
  } catch (error) {
    return null;
  }
}

function getOpposite(player) {
  return player === 'black' ? 'white' : 'black';
}

function getPlayerName(player) {
  return player === 'black' ? 'Qora' : 'Oq';
}

function formatSquare(row, col) {
  return `${String.fromCharCode(65 + col)}${8 - row}`;
}

function isDarkSquare(row, col) {
  return (row + col) % 2 === 1;
}

function insideBoard(row, col) {
  return row >= 0 && col >= 0 && row < 8 && col < 8;
}

function cloneBoard(board) {
  return board.map(row => row.map(cell => cell ? { ...cell } : null));
}

function getAvailableMoves(board, row, col) {
  const piece = board[row][col];
  if (!piece) return [];
  const moves = [];
  const dirs = piece.king ? [ ...directions.black, ...directions.white ] : directions[piece.player];

  for (const [dr, dc] of dirs) {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (insideBoard(nextRow, nextCol) && !board[nextRow][nextCol]) {
      moves.push({ row: nextRow, col: nextCol, capture: null });
    }
    const landRow = row + dr * 2;
    const landCol = col + dc * 2;
    if (
      insideBoard(landRow, landCol) &&
      !board[landRow][landCol] &&
      board[nextRow] &&
      board[nextRow][nextCol] &&
      board[nextRow][nextCol].player === getOpposite(piece.player)
    ) {
      moves.push({ row: landRow, col: landCol, capture: { row: nextRow, col: nextCol } });
    }
  }
  return moves;
}

function findCapturePaths(board, row, col, piece, visited = []) {
  const dirs = piece.king ? [ ...directions.black, ...directions.white ] : directions[piece.player];
  let results = [];

  for (const [dr, dc] of dirs) {
    const midRow = row + dr;
    const midCol = col + dc;
    const landRow = row + dr * 2;
    const landCol = col + dc * 2;

    if (!insideBoard(landRow, landCol)) continue;
    if (board[landRow][landCol]) continue;
    const midPiece = board[midRow] && board[midRow][midCol];
    if (!midPiece || midPiece.player !== getOpposite(piece.player)) continue;

    const boardAfter = cloneBoard(board);
    boardAfter[row][col] = null;
    boardAfter[midRow][midCol] = null;
    boardAfter[landRow][landCol] = { ...piece };
    const promoted = shouldPromote(piece.player, landRow) || piece.king;
    boardAfter[landRow][landCol].king = promoted;

    const more = findCapturePaths(boardAfter, landRow, landCol, boardAfter[landRow][landCol], [ ...visited, `${midRow},${midCol}` ]);
    if (more.length === 0) {
      results.push({ row: landRow, col: landCol, captures: [ { row: midRow, col: midCol } ] });
    } else {
      for (const path of more) {
        results.push({ row: landRow, col: landCol, captures: [ { row: midRow, col: midCol } ].concat(path.captures) });
      }
    }
  }
  return results;
}

function findAllCaptureMoves(board, player) {
  const captureMoves = [];
  board.forEach((rowArr, row) => {
    rowArr.forEach((cell, col) => {
      if (cell && cell.player === player) {
        const paths = findCapturePaths(board, row, col, cell);
        for (const path of paths) {
          captureMoves.push({ from: { row, col }, to: { row: path.row, col: path.col }, captures: path.captures });
        }
      }
    });
  });
  return captureMoves;
}

function anyCaptureAvailable(board, player) {
  return findAllCaptureMoves(board, player).length > 0;
}

function getLegalMoves(board, row, col) {
  const piece = board[row][col];
  if (!piece) return [];
  const captures = findAllCaptureMoves(board, piece.player).filter(move => move.from.row === row && move.from.col === col);
  if (captures.length > 0) {
    return captures.map(move => ({ row: move.to.row, col: move.to.col, captures: move.captures }));
  }
  if (anyCaptureAvailable(board, piece.player)) return [];

  return getAvailableMoves(board, row, col);
}

function shouldPromote(player, row) {
  return (player === 'black' && row === 0) || (player === 'white' && row === 7);
}

function renderBoard() {
  boardElement.innerHTML = '';
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const square = document.createElement('button');
      square.type = 'button';
      square.className = `square ${isDarkSquare(row, col) ? 'dark' : 'light'}`;
      square.dataset.row = row;
      square.dataset.col = col;
      square.addEventListener('click', onSquareClick);

      if (selected && selected.row === row && selected.col === col) {
        square.classList.add('selected');
      }

      const matchMove = possibleMoves.find(m => m.row === row && m.col === col);
      if (matchMove) {
        square.classList.add('highlight');
        if (matchMove.captures && matchMove.captures.length > 0) {
          square.classList.add('capture');
        }
      }

      const cell = state.board[row][col];
      if (cell) {
        const piece = document.createElement('div');
        piece.className = `piece ${cell.player}`;
        if (cell.king) {
          const badge = document.createElement('div');
          badge.className = 'king-badge';
          badge.textContent = 'D';
          piece.appendChild(badge);
        }
        square.appendChild(piece);
      }
      boardElement.appendChild(square);
    }
  }
}

function updateStatus() {
  if (state.finished) {
    statusText.textContent = state.finished;
    activePlayerChip.className = 'player-chip';
    return;
  }
  statusText.textContent = `${getPlayerName(state.turn)} yuradi`;
  activePlayerChip.className = `player-chip ${state.turn} active`;
}

function renderStats() {
  const counts = getPieceCount(state.board);
  blackCountText.textContent = counts.black;
  whiteCountText.textContent = counts.white;
  lastMoveText.textContent = state.lastMove || 'Hozircha yurish yo‘q.';
}

function getPieceCount(board) {
  return board.flat().filter(p => p).reduce((acc, cell) => {
    acc[cell.player] += 1;
    return acc;
  }, { black: 0, white: 0 });
}

function getLegalMovesForPlayer(board, player) {
  const moves = [];
  board.forEach((rowArr, row) => {
    rowArr.forEach((cell, col) => {
      if (cell && cell.player === player) {
        const legal = getLegalMoves(board, row, col);
        if (legal.length > 0) moves.push({ from: { row, col }, moves: legal });
      }
    });
  });
  return moves;
}

function evaluateGameEnd() {
  const counts = getPieceCount(state.board);
  if (counts.black === 0) {
    state.finished = 'Oq g‘olib bo‘ldi!';
    return;
  }
  if (counts.white === 0) {
    state.finished = 'Qora g‘olib bo‘ldi!';
    return;
  }
  const legal = getLegalMovesForPlayer(state.board, state.turn);
  if (legal.length === 0) {
    state.finished = `${state.turn === 'black' ? 'Qora' : 'Oq'} yurish qila olmaydi. ${state.turn === 'black' ? 'Oq' : 'Qora'} g‘olib!`;
    return;
  }
}

function updateTimer() {
  if (state.finished) return;
  const elapsed = Date.now() - state.startTime;
  const remaining = Math.max(0, 30 * 60 * 1000 - elapsed);
  const minutes = String(Math.floor(remaining / 60000)).padStart(2, '0');
  const seconds = String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0');
  timerText.textContent = `${minutes}:${seconds}`;
  if (remaining === 0) {
    const counts = getPieceCount(state.board);
    if (counts.black > counts.white) {
      state.finished = '30 daqiqadan keyin Qora g‘olib!';
    } else if (counts.white > counts.black) {
      state.finished = '30 daqiqadan keyin Oq g‘olib!';
    } else {
      state.finished = '30 daqiqadan keyin durang!';
    }
    clearInterval(timerInterval);
    updateStatus();
    saveState();
  }
}

function resetGame() {
  state = {
    board: createInitialBoard(),
    turn: 'black',
    startTime: Date.now(),
    finished: null,
    lastMove: null,
  };
  selected = null;
  possibleMoves = [];
  saveState();
  renderBoard();
  updateStatus();
  renderStats();
  updateTimer();
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
}

function movePiece(from, to, captureCoords) {
  const board = cloneBoard(state.board);
  const piece = board[from.row][from.col];
  board[from.row][from.col] = null;
  board[to.row][to.col] = { ...piece };
  if (shouldPromote(piece.player, to.row)) {
    board[to.row][to.col].king = true;
  }
  if (captureCoords) {
    if (Array.isArray(captureCoords)) {
      captureCoords.forEach(coord => {
        board[coord.row][coord.col] = null;
      });
    } else {
      board[captureCoords.row][captureCoords.col] = null;
    }
  }
  state.board = board;
  state.lastMove = `${getPlayerName(piece.player)}: ${formatSquare(from.row, from.col)} → ${formatSquare(to.row, to.col)}`;
}

function onSquareClick(event) {
  if (state.finished) return;
  const row = Number(event.currentTarget.dataset.row);
  const col = Number(event.currentTarget.dataset.col);
  const clickedPiece = state.board[row][col];

  if (selected) {
    const move = possibleMoves.find(m => m.row === row && m.col === col);
    if (move) {
      if (move.captures && move.captures.length > 0) {
        movePiece(selected, { row, col }, move.captures);
      } else {
        movePiece(selected, { row, col }, null);
      }
      const pieceAfter = state.board[row][col];
      const nextCaptures = move.captures && move.captures.length > 0 ? findCapturePaths(state.board, row, col, pieceAfter) : [];
      if (nextCaptures.length > 0 && move.captures && move.captures.length > 0) {
        possibleMoves = nextCaptures.map(path => ({ row: path.row, col: path.col, captures: path.captures }));
        selected = { row, col };
        renderBoard();
        updateStatus();
        renderStats();
        saveState();
        return;
      }
      state.turn = getOpposite(state.turn);
      selected = null;
      possibleMoves = [];
      evaluateGameEnd();
      renderBoard();
      updateStatus();
      renderStats();
      saveState();
      return;
    }
    selected = null;
    possibleMoves = [];
    renderBoard();
    return;
  }

  if (clickedPiece && clickedPiece.player === state.turn) {
    const legal = getLegalMoves(state.board, row, col);
    if (legal.length === 0) return;
    selected = { row, col };
    possibleMoves = legal;
    renderBoard();
  }
}

resetButton.addEventListener('click', () => {
  if (confirm('Yangi o‘yinni boshlaysizmi? Joriy o‘yinni yo‘qotasiz.')) {
    resetGame();
  }
});

function initializeGame() {
  const loaded = loadState();
  if (loaded) {
    state = loaded;
  } else {
    state = {
      board: createInitialBoard(),
      turn: 'black',
      startTime: Date.now(),
      finished: null,
      lastMove: null,
    };
    saveState();
  }
  selected = null;
  possibleMoves = [];
  renderBoard();
  updateStatus();
  renderStats();
  updateTimer();
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
}

initializeGame();
