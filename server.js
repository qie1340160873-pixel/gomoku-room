const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const BOARD_SIZE = 15;

app.use(express.static(path.join(__dirname, "public")));

const rooms = new Map();

function newBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
}

function publicRoom(room) {
  return {
    code: room.code,
    board: room.board,
    turn: room.turn,
    winner: room.winner,
    players: room.players.map(p => ({
      socketId: p.socketId,
      name: p.name,
      color: p.color
    })),
    spectators: room.spectators.length
  };
}

function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function checkWinner(board, row, col, color) {
  const directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1]
  ];

  for (const [dr, dc] of directions) {
    let count = 1;

    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;

      while (
        r >= 0 && r < BOARD_SIZE &&
        c >= 0 && c < BOARD_SIZE &&
        board[r][c] === color
      ) {
        count++;
        r += dr * sign;
        c += dc * sign;
      }
    }

    if (count >= 5) return true;
  }

  return false;
}

function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code || !rooms.has(code)) return;

  const room = rooms.get(code);
  room.players = room.players.filter(p => p.socketId !== socket.id);
  room.spectators = room.spectators.filter(id => id !== socket.id);

  if (room.players.length === 1) {
    room.players[0].color = 1;
    room.turn = 1;
  }

  socket.leave(code);
  socket.data.roomCode = null;

  if (room.players.length === 0 && room.spectators.length === 0) {
    rooms.delete(code);
  } else {
    io.to(code).emit("room:update", publicRoom(room));
  }
}

io.on("connection", (socket) => {
  socket.on("room:create", ({ name }, reply) => {
    leaveCurrentRoom(socket);

    const code = generateCode();
    const room = {
      code,
      board: newBoard(),
      turn: 1,
      winner: 0,
      players: [{
        socketId: socket.id,
        name: (name || "玩家 1").trim().slice(0, 20),
        color: 1
      }],
      spectators: []
    };

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    reply({ ok: true, room: publicRoom(room), role: "player", myColor: 1 });
  });

  socket.on("room:join", ({ code, name }, reply) => {
    leaveCurrentRoom(socket);

    const normalized = String(code || "").trim().toUpperCase();
    const room = rooms.get(normalized);

    if (!room) {
      reply({ ok: false, message: "找不到這個房間。" });
      return;
    }

    socket.join(normalized);
    socket.data.roomCode = normalized;

    if (room.players.length < 2) {
      const color = room.players.length === 0 ? 1 : 2;
      room.players.push({
        socketId: socket.id,
        name: (name || `玩家 ${color}`).trim().slice(0, 20),
        color
      });
      io.to(normalized).emit("room:update", publicRoom(room));
      reply({ ok: true, room: publicRoom(room), role: "player", myColor: color });
      return;
    }

    room.spectators.push(socket.id);
    io.to(normalized).emit("room:update", publicRoom(room));
    reply({ ok: true, room: publicRoom(room), role: "spectator", myColor: 0 });
  });

  socket.on("game:move", ({ row, col }, reply) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (!room) {
      reply?.({ ok: false, message: "房間不存在。" });
      return;
    }

    const player = room.players.find(p => p.socketId === socket.id);
    if (!player) {
      reply?.({ ok: false, message: "觀戰者不能落子。" });
      return;
    }

    if (room.players.length < 2) {
      reply?.({ ok: false, message: "等待第二位玩家加入。" });
      return;
    }

    if (room.winner) {
      reply?.({ ok: false, message: "本局已結束。" });
      return;
    }

    if (player.color !== room.turn) {
      reply?.({ ok: false, message: "還未輪到你。" });
      return;
    }

    const r = Number(row);
    const c = Number(col);

    if (
      !Number.isInteger(r) || !Number.isInteger(c) ||
      r < 0 || r >= BOARD_SIZE ||
      c < 0 || c >= BOARD_SIZE
    ) {
      reply?.({ ok: false, message: "無效位置。" });
      return;
    }

    if (room.board[r][c] !== 0) {
      reply?.({ ok: false, message: "這個位置已有棋子。" });
      return;
    }

    room.board[r][c] = player.color;

    if (checkWinner(room.board, r, c, player.color)) {
      room.winner = player.color;
    } else {
      room.turn = player.color === 1 ? 2 : 1;
    }

    io.to(code).emit("room:update", publicRoom(room));
    reply?.({ ok: true });
  });

  socket.on("game:reset", (_, reply) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (!room) {
      reply?.({ ok: false, message: "房間不存在。" });
      return;
    }

    const player = room.players.find(p => p.socketId === socket.id);
    if (!player) {
      reply?.({ ok: false, message: "只有玩家可以重新開始。" });
      return;
    }

    room.board = newBoard();
    room.turn = 1;
    room.winner = 0;

    io.to(code).emit("room:update", publicRoom(room));
    reply?.({ ok: true });
  });

  socket.on("room:leave", () => leaveCurrentRoom(socket));
  socket.on("disconnect", () => leaveCurrentRoom(socket));
});

server.listen(PORT, () => {
  console.log(`Gomoku platform running at http://localhost:${PORT}`);
});
