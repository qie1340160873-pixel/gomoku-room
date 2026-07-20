const socket = io();

const lobby = document.querySelector("#lobby");
const game = document.querySelector("#game");
const nameInput = document.querySelector("#name");
const roomCodeInput = document.querySelector("#roomCode");
const createBtn = document.querySelector("#createBtn");
const joinBtn = document.querySelector("#joinBtn");
const copyBtn = document.querySelector("#copyBtn");
const leaveBtn = document.querySelector("#leaveBtn");
const resetBtn = document.querySelector("#resetBtn");
const boardEl = document.querySelector("#board");

const codeEl = document.querySelector("#code");
const statusEl = document.querySelector("#status");
const roleTextEl = document.querySelector("#roleText");
const blackPlayerEl = document.querySelector("#blackPlayer");
const whitePlayerEl = document.querySelector("#whitePlayer");
const spectatorsEl = document.querySelector("#spectators");
const lobbyMessageEl = document.querySelector("#lobbyMessage");
const gameMessageEl = document.querySelector("#gameMessage");

let currentRoom = null;
let myColor = 0;
let role = "spectator";

function getName() {
  return nameInput.value.trim() || "匿名玩家";
}

function showLobby() {
  lobby.classList.remove("hidden");
  game.classList.add("hidden");
  currentRoom = null;
  myColor = 0;
  role = "spectator";
}

function showGame(room) {
  currentRoom = room;
  lobby.classList.add("hidden");
  game.classList.remove("hidden");
  renderRoom();
}

function roomPlayer(color) {
  return currentRoom?.players?.find(player => player.color === color);
}

function renderRoom() {
  if (!currentRoom) return;

  codeEl.textContent = currentRoom.code;
  blackPlayerEl.textContent = roomPlayer(1)?.name || "等待中";
  whitePlayerEl.textContent = roomPlayer(2)?.name || "等待中";
  spectatorsEl.textContent = currentRoom.spectators ?? 0;

  if (role === "spectator") {
    roleTextEl.textContent = "你目前是觀戰者";
  } else {
    roleTextEl.textContent = `你是${myColor === 1 ? "黑棋" : "白棋"}`;
  }

  if (currentRoom.winner) {
    statusEl.textContent = `${currentRoom.winner === 1 ? "黑棋" : "白棋"}勝出`;
  } else if (currentRoom.players.length < 2) {
    statusEl.textContent = "等待玩家加入";
  } else {
    statusEl.textContent = `輪到${currentRoom.turn === 1 ? "黑棋" : "白棋"}`;
  }

  renderBoard();
}

function renderBoard() {
  boardEl.innerHTML = "";

  currentRoom.board.forEach((row, rowIndex) => {
    row.forEach((value, colIndex) => {
      const cell = document.createElement("button");
      cell.className = "cell";
      cell.setAttribute("aria-label", `第 ${rowIndex + 1} 行，第 ${colIndex + 1} 列`);

      if (value === 1) cell.classList.add("black-piece");
      if (value === 2) cell.classList.add("white-piece");

      const canPreview =
        value === 0 &&
        role === "player" &&
        myColor === currentRoom.turn &&
        currentRoom.players.length === 2 &&
        !currentRoom.winner;

      if (canPreview) {
        cell.addEventListener("mouseenter", () => cell.classList.add("preview"));
        cell.addEventListener("mouseleave", () => cell.classList.remove("preview"));
      }

      cell.addEventListener("click", () => {
        gameMessageEl.textContent = "";
        socket.emit("game:move", { row: rowIndex, col: colIndex }, (result) => {
          if (!result?.ok) {
            gameMessageEl.textContent = result?.message || "無法落子。";
          }
        });
      });

      boardEl.appendChild(cell);
    });
  });
}

createBtn.addEventListener("click", () => {
  lobbyMessageEl.textContent = "";
  socket.emit("room:create", { name: getName() }, (result) => {
    if (!result?.ok) {
      lobbyMessageEl.textContent = result?.message || "建立房間失敗。";
      return;
    }

    myColor = result.myColor;
    role = result.role;
    showGame(result.room);
  });
});

joinBtn.addEventListener("click", () => {
  lobbyMessageEl.textContent = "";
  const code = roomCodeInput.value.trim().toUpperCase();

  if (!code) {
    lobbyMessageEl.textContent = "請輸入房間代碼。";
    return;
  }

  socket.emit("room:join", { code, name: getName() }, (result) => {
    if (!result?.ok) {
      lobbyMessageEl.textContent = result?.message || "加入房間失敗。";
      return;
    }

    myColor = result.myColor;
    role = result.role;
    showGame(result.room);
  });
});

copyBtn.addEventListener("click", async () => {
  if (!currentRoom) return;

  try {
    await navigator.clipboard.writeText(currentRoom.code);
    copyBtn.textContent = "已複製";
    setTimeout(() => copyBtn.textContent = "複製", 1200);
  } catch {
    gameMessageEl.textContent = `房間代碼：${currentRoom.code}`;
  }
});

leaveBtn.addEventListener("click", () => {
  socket.emit("room:leave");
  showLobby();
});

resetBtn.addEventListener("click", () => {
  gameMessageEl.textContent = "";
  socket.emit("game:reset", null, (result) => {
    if (!result?.ok) {
      gameMessageEl.textContent = result?.message || "無法重新開始。";
    }
  });
});

roomCodeInput.addEventListener("input", () => {
  roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
});

socket.on("room:update", (room) => {
  currentRoom = room;
  renderRoom();
});

socket.on("connect", () => {
  lobbyMessageEl.textContent = "";
});

socket.on("disconnect", () => {
  gameMessageEl.textContent = "連線中斷，正在嘗試重新連接。";
});

showLobby();
