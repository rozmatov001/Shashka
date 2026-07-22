const STORAGE_KEY = 'shashka-game-state';
const boardElement = document.getElementById('board');
const statusText = document.getElementById('statusText');
const timerText = document.getElementById('timerText');
const resetButton = document.getElementById('resetButton');
const activePlayerChip = document.getElementById('activePlayerChip');
const blackCountText = document.getElementById('blackCount');
const whiteCountText = document.getElementById('whiteCount');
const lastMoveText = document.getElementById('lastMoveText');
const gameOverModal = document.getElementById('gameOverModal');
const gameOverMessage = document.getElementById('gameOverMessage');
const playAgainButton = document.getElementById('playAgainButton');

const directions = {
  black: [ [-1, -1], [-1, 1] ],
  white: [ [1, -1], [1, 1] ],
};
const diagonalDirections = [ [-1, -1], [-1, 1], [1, -1], [1, 1] ];

const AI_PLAYER = 'white';

let state = null;
let selected = null;
let possibleMoves = [];
let timerInterval = null;
let statusHint = '';

function getCaptureHint(moves) {
  const maxCaptures = moves.reduce((max, move) => Math.max(max, move.captures?.length || 0), 0);
  if (maxCaptures > 1) {
    return `${maxCaptures} ta ketma-ket yeyish mumkin`;
  }
  if (maxCaptures === 1) {
    return 'Olish majburiy';
  }
  return '';
}

function formatLastMove(moveText, captureCoords) {
  if (Array.isArray(captureCoords) && captureCoords.length > 1) {
    return `${moveText} (${captureCoords.length} ta o‘lish)`;
  }
  return moveText;
}

function isAIPlayer(player) {
  return player === AI_PLAYER;
}

function getAllLegalMoves(board, player) {
  return getLegalMovesForPlayer(board, player).flatMap(({ from, moves }) =>
    moves.map(move => ({ from, to: { row: move.row, col: move.col }, captures: move.captures }))
  );
}

function evaluateBoardForAI(board) {
  const counts = getPieceCount(board);
  return counts[AI_PLAYER] - counts[getOpposite(AI_PLAYER)];
}

function chooseAIMove(board, player) {
  const allMoves = getAllLegalMoves(board, player);
  if (allMoves.length === 0) return null;

  const scored = allMoves.map(move => {
    const captureCount = Array.isArray(move.captures) ? move.captures.length : 0;
    const piece = board[move.from.row][move.from.col];
    const promotion = !piece.king && shouldPromote(piece.player, move.to.row);
    let score = captureCount * 120 + (promotion ? 80 : 0) + (piece.king ? 15 : 0);

    const candidateBoard = cloneBoard(board);
    candidateBoard[move.from.row][move.from.col] = null;
    candidateBoard[move.to.row][move.to.col] = { ...piece, king: shouldPromote(piece.player, move.to.row) || piece.king };
    if (move.captures) {
      move.captures.forEach(coord => {
        candidateBoard[coord.row][coord.col] = null;
      });
    }
    score += evaluateBoardForAI(candidateBoard);
    return { move, score };
  });

  const bestScore = Math.max(...scored.map(entry => entry.score));
  const bestMoves = scored.filter(entry => entry.score === bestScore).map(entry => entry.move);
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function performAIMove() {
  if (state.finished || !isAIPlayer(state.turn)) return;
  const move = chooseAIMove(state.board, state.turn);
  if (!move) {
    evaluateGameEnd();
    updateStatus();
    saveState();
    return;
  }

  movePiece(move.from, move.to, move.captures || null);
  state.turn = getOpposite(state.turn);
  selected = null;
  possibleMoves = [];
  evaluateGameEnd();
  renderBoard();
  updateStatus();
  renderStats();
  saveState();
}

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

function getKingMoves(board, row, col, player) {
  const moves = [];
  for (const [dr, dc] of diagonalDirections) {
    let step = 1;
    while (true) {
      const nextRow = row + dr * step;
      const nextCol = col + dc * step;
      if (!insideBoard(nextRow, nextCol) || board[nextRow][nextCol]) break;
      moves.push({ row: nextRow, col: nextCol, captures: null });
      step += 1;
    }
  }
  return moves;
}

function getAvailableMoves(board, row, col) {
  const piece = board[row][col];
  if (!piece) return [];
  if (piece.king) {
    return getKingMoves(board, row, col, piece.player);
  }
  const moves = [];
  const dirs = directions[piece.player];
  const captureDirs = diagonalDirections;

  for (const [dr, dc] of dirs) {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (insideBoard(nextRow, nextCol) && !board[nextRow][nextCol]) {
      moves.push({ row: nextRow, col: nextCol, capture: null });
    }
  }

  for (const [dr, dc] of captureDirs) {
    const nextRow = row + dr;
    const nextCol = col + dc;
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
  const paths = [];
  const dirs = diagonalDirections;

  for (const [dr, dc] of dirs) {
    if (piece.king) {
      let step = 1;
      let enemyFound = null;
      while (true) {
        const midRow = row + dr * step;
        const midCol = col + dc * step;
        if (!insideBoard(midRow, midCol)) break;
        const midPiece = board[midRow][midCol];
        if (!enemyFound) {
          if (!midPiece) {
            step += 1;
            continue;
          }
          if (midPiece.player === piece.player) break;
          if (visited.includes(`${midRow},${midCol}`)) break;
          enemyFound = { row: midRow, col: midCol };
          step += 1;
          continue;
        }
        if (midPiece) break;
        const landRow = midRow;
        const landCol = midCol;
        const boardAfter = cloneBoard(board);
        boardAfter[row][col] = null;
        boardAfter[enemyFound.row][enemyFound.col] = null;
        boardAfter[landRow][landCol] = { ...piece, king: true };
        const more = findCapturePaths(boardAfter, landRow, landCol, boardAfter[landRow][landCol], [ ...visited, `${enemyFound.row},${enemyFound.col}` ]);
        if (more.length === 0) {
          paths.push({ row: landRow, col: landCol, captures: [ enemyFound ] });
        } else {
          for (const path of more) {
            paths.push({ row: landRow, col: landCol, captures: [ enemyFound ].concat(path.captures) });
          }
        }
        step += 1;
      }
    } else {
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
        paths.push({ row: landRow, col: landCol, captures: [ { row: midRow, col: midCol } ] });
      } else {
        for (const path of more) {
          paths.push({ row: landRow, col: landCol, captures: [ { row: midRow, col: midCol } ].concat(path.captures) });
        }
      }
    }
  }
  return paths;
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
          if (matchMove.captures.length > 1) {
            square.classList.add('capture-multi');
          }
        }
      }

      const captureSquares = selected ? possibleMoves.flatMap(move => move.captures || []).map(coord => `${coord.row},${coord.col}`) : [];
      if (captureSquares.includes(`${row},${col}`)) {
        square.classList.add('capture-route');
      }

      const cell = state.board[row][col];
      if (cell) {
        const piece = document.createElement('div');
        piece.className = `piece ${cell.player}`;
        if (cell.king) {
          const badge = document.createElement('div');
          badge.className = 'king-badge';
          badge.textContent = '♕';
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
  statusText.textContent = `${getPlayerName(state.turn)} yuradi${statusHint ? ` — ${statusHint}` : ''}`;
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
    showGameOverModal(state.finished);
    return;
  }
  if (counts.white === 0) {
    state.finished = 'Qora g‘olib bo‘ldi!';
    showGameOverModal(state.finished);
    return;
  }
  const legal = getLegalMovesForPlayer(state.board, state.turn);
  if (legal.length === 0) {
    state.finished = `${state.turn === 'black' ? 'Qora' : 'Oq'} yurish qila olmaydi. ${state.turn === 'black' ? 'Oq' : 'Qora'} g‘olib!`;
    showGameOverModal(state.finished);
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
    showGameOverModal(state.finished);
    saveState();
  }
}

function resetGame() {
  hideGameOverModal();
  statusHint = '';
  state = {
    board: createInitialBoard(),
    turn: 'white',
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
  if (!state.finished && isAIPlayer(state.turn)) {
    setTimeout(performAIMove, 350);
  }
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
  state.lastMove = formatLastMove(
    `${getPlayerName(piece.player)}: ${formatSquare(from.row, from.col)} → ${formatSquare(to.row, to.col)}`,
    captureCoords
  );
}

function onSquareClick(event) {
  if (state.finished) return;
  const row = Number(event.currentTarget.dataset.row);
  const col = Number(event.currentTarget.dataset.col);
  const clickedPiece = state.board[row][col];

  if (isAIPlayer(state.turn)) {
    return;
  }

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
        statusHint = getCaptureHint(possibleMoves) || 'Yana olishingiz mumkin';
        renderBoard();
        updateStatus();
        renderStats();
        saveState();
        return;
      }
      state.turn = getOpposite(state.turn);
      selected = null;
      possibleMoves = [];
      statusHint = '';
      evaluateGameEnd();
      renderBoard();
      updateStatus();
      renderStats();
      saveState();
      if (!state.finished && isAIPlayer(state.turn)) {
        setTimeout(performAIMove, 350);
      }
      return;
    }
    selected = null;
    possibleMoves = [];
    statusHint = '';
    renderBoard();
    updateStatus();
    return;
  }

  if (clickedPiece && clickedPiece.player === state.turn) {
    const legal = getLegalMoves(state.board, row, col);
    if (legal.length === 0) return;
    selected = { row, col };
    possibleMoves = legal;
    statusHint = getCaptureHint(legal);
    renderBoard();
    updateStatus();
  }
}

resetButton.addEventListener('click', () => {
  if (confirm('Yangi o‘yinni boshlaysizmi? Joriy o‘yinni yo‘qotasiz.')) {
    resetGame();
  }
});

playAgainButton.addEventListener('click', () => {
  resetGame();
});

function showGameOverModal(message) {
  if (!gameOverModal) return;
  gameOverMessage.textContent = message;
  gameOverModal.classList.add('modal--visible');
}

function hideGameOverModal() {
  if (!gameOverModal) return;
  gameOverModal.classList.remove('modal--visible');
}

function initializeGame() {
  const loaded = loadState();
  if (loaded) {
    state = loaded;
  } else {
    state = {
      board: createInitialBoard(),
      turn: 'white',
      startTime: Date.now(),
      finished: null,
      lastMove: null,
    };
    saveState();
  }
  selected = null;
  possibleMoves = [];
  statusHint = '';
  renderBoard();
  updateStatus();
  renderStats();
  if (state.finished) {
    showGameOverModal(state.finished);
  } else {
    hideGameOverModal();
  }
  updateTimer();
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
  if (!state.finished && isAIPlayer(state.turn)) {
    setTimeout(performAIMove, 350);
  }
}

initializeGame();
