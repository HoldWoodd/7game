const ROOM_PREFIX = "7game-room-";

const lobby = document.querySelector("#lobby");
const room = document.querySelector("#room");
const createButton = document.querySelector("#create-room");
const joinForm = document.querySelector("#join-form");
const roomInput = document.querySelector("#room-code");
const lobbyMessage = document.querySelector("#lobby-message");
const roomTitle = document.querySelector("#room-title");
const copyButton = document.querySelector("#copy-code");
const leaveButton = document.querySelector("#leave-room");
const statusText = document.querySelector("#connection-status");
const statusDot = document.querySelector("#status-dot");
const playerOne = document.querySelector("#player-one");
const playerTwo = document.querySelector("#player-two");
const playerTwoState = document.querySelector("#player-two-state");
const playerTwoCard = document.querySelector("#player-two-card");
const tradeCard = document.querySelector("#trade-card");
const drawDeck = document.querySelector("#draw-deck");
const scoreElement = document.querySelector("#score");

let peer = null;
let connection = null;
let roomCode = "";
let isHost = false;
let score = 0;

function makeRoomCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function showRoom(code, host) {
  roomCode = code;
  isHost = host;
  roomTitle.textContent = code;
  playerOne.textContent = host ? "你（房主）" : "房主";
  playerTwo.textContent = host ? "等待玩家" : "你（玩家 2）";
  lobby.classList.add("hidden");
  room.classList.remove("hidden");
  document.body.classList.add("game-active");
  tradeCard.disabled = false;
  drawDeck.disabled = false;
  setStatus(host ? "等待另一位玩家加入…" : "正在加入房间…", false);
}

function setStatus(text, connected) {
  statusText.textContent = text;
  statusDot.classList.toggle("connected", connected);
  statusDot.classList.toggle("waiting", !connected);
}

function showError(message) {
  lobbyMessage.textContent = message;
  createButton.disabled = false;
}

function createPeer(id) {
  return new Peer(id, { debug: 1 });
}

function wireConnection(conn) {
  connection = conn;

  conn.on("open", () => {
    setStatus("两位玩家已连接，可以开始游戏！", true);
    playerTwo.textContent = isHost ? "玩家 2" : "你（玩家 2）";
    playerTwoState.classList.add("online");
    playerTwoCard.classList.add("connected");
    send({ type: "sync", score });
  });

  conn.on("data", (data) => {
    if (data?.type === "score" || data?.type === "sync") {
      score = Number(data.score) || 0;
      scoreElement.textContent = String(score).padStart(2, "0");
    }
  });

  conn.on("close", () => {
    setStatus("另一位玩家已离开", false);
    playerTwo.textContent = "等待玩家";
    playerTwoState.classList.remove("online");
    playerTwoCard.classList.remove("connected");
  });

  conn.on("error", () => setStatus("玩家连接出现问题，请刷新后重试", false));
}

function send(payload) {
  if (connection?.open) connection.send(payload);
}

function hostRoom() {
  createButton.disabled = true;
  lobbyMessage.textContent = "";
  const code = makeRoomCode();
  showRoom(code, true);
  peer = createPeer(`${ROOM_PREFIX}${code}`);

  peer.on("open", () => setStatus("等待另一位玩家加入…", false));
  peer.on("connection", (conn) => {
    if (connection?.open) {
      conn.close();
      return;
    }
    wireConnection(conn);
  });
  peer.on("error", (error) => {
    if (error.type === "unavailable-id") {
      peer.destroy();
      hostRoom();
    } else {
      setStatus("创建房间失败，请刷新后重试", false);
    }
  });
}

function joinRoom(code) {
  lobbyMessage.textContent = "";
  showRoom(code, false);
  peer = createPeer();

  peer.on("open", () => {
    const conn = peer.connect(`${ROOM_PREFIX}${code}`, { reliable: true });
    wireConnection(conn);
    window.setTimeout(() => {
      if (!conn.open) setStatus("未找到房间，请检查房间号", false);
    }, 8000);
  });
  peer.on("error", () => setStatus("加入失败，请检查房间号或稍后重试", false));
}

createButton.addEventListener("click", hostRoom);

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = roomInput.value.trim();
  if (!/^\d{6}$/.test(code)) {
    showError("请输入正确的 6 位房间号。");
    return;
  }
  joinRoom(code);
});

roomInput.addEventListener("input", () => {
  roomInput.value = roomInput.value.replace(/\D/g, "").slice(0, 6);
  lobbyMessage.textContent = "";
});

function registerTableInteraction(kind) {
  score += 1;
  scoreElement.textContent = String(score).padStart(2, "0");
  send({ type: "score", score, action: kind });
}

tradeCard.addEventListener("click", () => {
  tradeCard.classList.toggle("selected");
  registerTableInteraction("trade");
});

drawDeck.addEventListener("click", () => {
  drawDeck.classList.remove("drawing");
  void drawDeck.offsetWidth;
  drawDeck.classList.add("drawing");
  registerTableInteraction("draw");
});

copyButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(roomCode);
  copyButton.classList.add("copied");
  window.setTimeout(() => copyButton.classList.remove("copied"), 900);
});

leaveButton.addEventListener("click", () => window.location.reload());

window.addEventListener("beforeunload", () => peer?.destroy());

if (typeof Peer === "undefined") {
  showError("联机组件加载失败，请检查网络后刷新页面。");
  createButton.disabled = true;
}
