const ROOM_PREFIX = "7game-room-";

const lobby = document.querySelector("#lobby");
const room = document.querySelector("#room");
const createButton = document.querySelector("#create-room");
const joinForm = document.querySelector("#join-form");
const spectateForm = document.querySelector("#spectate-form");
const roomInput = document.querySelector("#room-code");
const roomCodeDisplay = document.querySelector("#room-code-display");
const roomNotFound = document.querySelector("#room-not-found");
const spectatorInput = document.querySelector("#spectator-code");
const spectatorCodeDisplay = document.querySelector("#spectator-code-display");
const spectatorRoomNotFound = document.querySelector("#spectator-room-not-found");
const roomMeta = document.querySelector("#room-meta");
const lobbyMessage = document.querySelector("#lobby-message");
const roomTitle = document.querySelector("#room-title");
const copyButton = document.querySelector("#copy-code");
const leaveButton = document.querySelector("#leave-room");
const rematchButton = document.querySelector("#rematch");
const trackerButton = document.querySelector("#tracker-toggle");
const cardTracker = document.querySelector("#card-tracker");
const gameResult = document.querySelector("#game-result");
const statusText = document.querySelector("#connection-status");
const statusDot = document.querySelector("#status-dot");
const playerOne = document.querySelector("#player-one");
const playerTwo = document.querySelector("#player-two");
const playerTwoState = document.querySelector("#player-two-state");
const selfTurnMark = document.querySelector("#self-turn-mark");
const opponentTurnMark = document.querySelector("#opponent-turn-mark");
const selfResultMark = document.querySelector("#self-result-mark");
const opponentResultMark = document.querySelector("#opponent-result-mark");
const tradeCard = document.querySelector("#trade-card");
const drawDeck = document.querySelector("#draw-deck");
const scoreElement = document.querySelector("#score");
const selfHand = document.querySelector("#self-hand");
const opponentHand = document.querySelector("#opponent-hand");
const centerSuit = document.querySelector("#center-suit");
const centerValue = document.querySelector("#center-value");
const drawSuit = document.querySelector("#draw-suit");
const drawValue = document.querySelector("#draw-value");
const turnInstruction = document.querySelector("#turn-instruction");
const opponentInstruction = document.querySelector("#opponent-instruction");

const CARD_SYMBOLS = ["󷟰", "󷡠", "󷠠", "󷠍", "󷟐", "󷞐", "󷡐"];
const CARD_VALUES = ["󷀩", "󷀪", "󷀫", "󷀬", "󷀭", "󷀮", "󷀱"];
const DECK_TENS_GLYPHS = { 1: "󷀱", 2: "󷀲", 3: "󷀳", 4: "󷀴" };

let peer = null;
let connection = null;
const spectatorConnections = new Set();
let roomCode = "";
let isHost = false;
let isSpectator = false;
let gameState = null;
let pendingJoinCode = "";
let pendingJoinMode = "player";
let joinAttemptTimer = null;
let trackerOpen = false;

function makeDeck() {
  return CARD_SYMBOLS.flatMap((symbol, symbolIndex) =>
    CARD_VALUES.map((value, valueIndex) => ({
      id: `${symbolIndex}-${valueIndex}`,
      symbol,
      value,
    })),
  );
}

function shuffle(cards) {
  for (let index = cards.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [cards[index], cards[randomIndex]] = [cards[randomIndex], cards[index]];
  }
  return cards;
}

function initializeGame() {
  const deck = shuffle(makeDeck());
  const playerOne = deck.splice(0, 9);
  const playerTwo = deck.splice(0, 9);
  const center = deck.shift();
  gameState = {
    playerOne,
    playerTwo,
    center,
    centerOwner: null,
    discardPile: [],
    seenByPlayer: {
      playerOne: [...playerOne.map((card) => card.id), center.id],
      playerTwo: [...playerTwo.map((card) => card.id), center.id],
    },
    deck,
    currentPlayer: Math.random() < 0.5 ? "playerOne" : "playerTwo",
    phase: "choose-source",
    selected: null,
    selectedSource: null,
    turnContext: null,
    lastAction: null,
    revealsByPlayer: { playerOne: [], playerTwo: [] },
    gameOver: false,
    winner: null,
    rematchReady: { playerOne: false, playerTwo: false },
  };
  renderGame();
}

function recordSeenCards(playerKeys, cards) {
  if (!gameState.seenByPlayer) {
    gameState.seenByPlayer = {
      playerOne: gameState.playerOne.map((card) => card.id),
      playerTwo: gameState.playerTwo.map((card) => card.id),
    };
  }
  playerKeys.forEach((playerKey) => {
    const seen = new Set(gameState.seenByPlayer[playerKey] ?? []);
    cards.filter(Boolean).forEach((card) => seen.add(card.id));
    gameState.seenByPlayer[playerKey] = [...seen];
  });
}

function isWinningHand(hand) {
  if (hand.length !== 9) return false;
  const sets = [];
  for (let first = 0; first <= hand.length - 3; first += 1) {
    const indexes = [first, first + 1, first + 2];
    const cards = indexes.map((index) => hand[index]);
    const sameSymbol = cards.every((card) => card.symbol === cards[0].symbol);
    const sameValue = cards.every((card) => card.value === cards[0].value);
    const values = cards.map((card) => CARD_VALUES.indexOf(card.value));
    const firstStep = values[1] - values[0];
    const secondStep = values[2] - values[1];
    const consecutive = Math.abs(firstStep) === 1 && secondStep === firstStep;
    if (sameSymbol || sameValue || consecutive) sets.push(indexes);
  }
  if (new Set(sets.flat()).size !== 9) return false;
  const connected = new Set([0]);
  let changed = true;
  while (changed) {
    changed = false;
    sets.forEach((set) => {
      if (!set.some((index) => connected.has(index))) return;
      set.forEach((index) => {
        if (connected.has(index)) return;
        connected.add(index);
        changed = true;
      });
    });
  }
  return connected.size === 9;
}

function createMiniCard(card, hidden) {
  const cardElement = document.createElement("div");
  cardElement.className = hidden ? "mini-card card-back" : "mini-card card-face";

  if (!hidden) {
    const symbol = document.createElement("span");
    const value = document.createElement("span");
    symbol.className = "alien-word exact-text mini-symbol";
    value.className = "alien-word exact-text mini-value";
    symbol.textContent = card.symbol;
    value.textContent = card.value;
    cardElement.append(symbol, value);
  }

  return cardElement;
}

function renderHand(container, cards, hidden, interactive, reveals = []) {
  container.replaceChildren();
  for (let index = 0; index < 10; index += 1) {
    const slot = document.createElement("div");
    slot.className = "hand-slot";
    if (cards[index] && !hidden) slot.append(createMiniCard(cards[index], false));
    if (hidden) {
      reveals.filter((reveal) => reveal.index === index).forEach((reveal) => {
        if (reveal.type === "card") {
          slot.append(createMiniCard(reveal.card, false));
        } else if (reveal.type === "played") {
          const marker = document.createElement("div");
          marker.className = "mini-card opponent-played alien-word exact-text";
          marker.innerHTML = "<span>󷏆</span><span></span>";
          slot.append(marker);
        }
      });
    }
    if (interactive) {
      slot.classList.add("interactive-slot");
      slot.addEventListener("click", () => handleHandSlotClick(index));
    }
    if (
      interactive
      && gameState.phase === "place"
      && gameState.currentPlayer === getOwnPlayerKey()
      && index === 9
    ) {
      const marker = document.createElement("span");
      marker.className = "placement-marker alien-word exact-text";
      const upperGlyph = document.createElement("i");
      const lowerGlyph = document.createElement("i");
      upperGlyph.textContent = "󷆀";
      lowerGlyph.textContent = "󷋧";
      marker.append(upperGlyph, lowerGlyph);
      slot.append(marker);
    }
    container.append(slot);
  }
}

function getOwnPlayerKey() {
  if (isSpectator) return null;
  return isHost ? "playerOne" : "playerTwo";
}

function getOtherPlayerKey() {
  if (isSpectator) return null;
  return isHost ? "playerTwo" : "playerOne";
}

function getViewedPlayerKey() {
  return isSpectator ? "playerOne" : getOwnPlayerKey();
}

function publishGameState() {
  renderGame();
  send({ type: "game-state", state: gameState });
}

function maybeRestartGame() {
  if (
    !isHost
    || !gameState?.gameOver
    || !gameState.rematchReady?.playerOne
    || !gameState.rematchReady?.playerTwo
  ) return false;
  initializeGame();
  send({ type: "game-state", state: gameState });
  return true;
}

function handleHandSlotClick(index) {
  if (!gameState || gameState.currentPlayer !== getOwnPlayerKey()) return;
  const hand = gameState[getOwnPlayerKey()];

  if (gameState.phase === "place" && gameState.selected && index <= hand.length) {
    hand.splice(index, 0, gameState.selected);
    gameState.turnContext.placedIndex = index;
    gameState.selected = null;
    gameState.selectedSource = null;
    gameState.phase = "discard";
    publishGameState();
    return;
  }

  if (gameState.phase === "discard" && hand[index]) {
    const playedCard = hand.splice(index, 1)[0];
    const actor = getOwnPlayerKey();
    const context = gameState.turnContext;
    const tookGivenCard = context?.source === "center"
      && context.sourceOwner
      && context.sourceOwner !== actor;
    const returnedSameCard = tookGivenCard && context.cardId === playedCard.id;
    const returnedDrawnCard = context?.source === "deck" && context.cardId === playedCard.id;
    const reveals = [];
    if (!returnedSameCard) {
      reveals.push({ index: returnedDrawnCard ? 9 : index, type: "played" });
      if (tookGivenCard) {
        const revealedIndex = index < context.placedIndex
          ? context.placedIndex - 1
          : context.placedIndex;
        reveals.push({ index: revealedIndex, type: "card", card: context.card });
      }
    }
    if (gameState.center) {
      if (!Array.isArray(gameState.discardPile)) gameState.discardPile = [];
      gameState.discardPile.push(gameState.center);
    }
    recordSeenCards(["playerOne", "playerTwo"], [playedCard]);
    gameState.center = playedCard;
    gameState.centerOwner = actor;
    gameState.revealsByPlayer[actor] = reveals;
    gameState.lastAction = {
      player: actor,
      card: playedCard,
      source: context?.source ?? null,
      promptVisible: true,
    };
    gameState.turnContext = null;
    if (isWinningHand(hand)) {
      gameState.gameOver = true;
      gameState.winner = actor;
      gameState.rematchReady = { playerOne: false, playerTwo: false };
      publishGameState();
      return;
    }
    gameState.phase = "choose-source";
    gameState.currentPlayer = getOtherPlayerKey();
    publishGameState();
  }
}

function appendInstructionGlyphs(container, text, className = "") {
  [...text].forEach((character) => {
    const span = document.createElement("span");
    span.className = `instruction-glyph ${className}`.trim();
    span.textContent = character;
    container.append(span);
  });
}

function renderCellNumber(element, value) {
  element.replaceChildren(...[...String(value)].map((character) => {
    const cell = document.createElement("span");
    cell.className = "number-cell";
    cell.textContent = character;
    return cell;
  }));
}

function renderDeckCount(element, count) {
  const [tens, ones] = count.toString(7).padStart(2, "0");
  renderCellNumber(element, `${DECK_TENS_GLYPHS[tens] ?? tens}${ones}`);
}

function renderCardTracker() {
  const viewedPlayerKey = gameState ? getViewedPlayerKey() : null;
  const seenIds = new Set();
  if (gameState && viewedPlayerKey) {
    (gameState.seenByPlayer?.[viewedPlayerKey] ?? []).forEach((id) => seenIds.add(id));
    gameState[viewedPlayerKey].forEach((card) => seenIds.add(card.id));
    if (isSpectator) {
      gameState.playerTwo.forEach((card) => seenIds.add(card.id));
      (gameState.seenByPlayer?.playerTwo ?? []).forEach((id) => seenIds.add(id));
    }
    if (gameState.selected && (isSpectator || gameState.currentPlayer === viewedPlayerKey)) {
      seenIds.add(gameState.selected.id);
    }
    (gameState.discardPile ?? []).forEach((card) => seenIds.add(card.id));
    if (gameState.center) seenIds.add(gameState.center.id);
  }

  const cells = [document.createElement("span")];
  CARD_SYMBOLS.forEach((symbol) => {
    const cell = document.createElement("span");
    cell.className = "tracker-cell tracker-header";
    cell.textContent = symbol;
    cells.push(cell);
  });
  CARD_VALUES.forEach((value, valueIndex) => {
    const rowHeader = document.createElement("span");
    rowHeader.className = "tracker-cell tracker-header";
    rowHeader.textContent = value;
    cells.push(rowHeader);
    CARD_SYMBOLS.forEach((symbol, symbolIndex) => {
      const cardId = `${symbolIndex}-${valueIndex}`;
      const cell = document.createElement("span");
      cell.className = "tracker-cell tracker-status";
      if (seenIds.has(cardId)) {
        cell.textContent = "󷅋";
        cell.classList.add("discarded");
      } else {
        cell.textContent = "󷅊";
      }
      cells.push(cell);
    });
  });
  cardTracker.replaceChildren(...cells);
}

function setTrackerOpen(open) {
  trackerOpen = open;
  lobby.classList.toggle("tracker-open", open);
  cardTracker.classList.toggle("hidden", !open);
  trackerButton.classList.toggle("active", open);
  trackerButton.setAttribute("aria-pressed", String(open));
  if (open) renderCardTracker();
}

function renderGlyphCells(element, value) {
  element.replaceChildren(...[...String(value)].map((character) => {
    const cell = document.createElement("span");
    cell.className = "glyph-cell";
    cell.textContent = character;
    return cell;
  }));
}

function renderPhaseInstruction(container, active, playerKey) {
  container.replaceChildren();

  if (active && gameState.phase === "place" && gameState.selected) {
    appendInstructionGlyphs(container, "󷌱󷏇");
    appendInstructionGlyphs(
      container,
      gameState.selected.symbol + gameState.selected.value,
      "instruction-card",
    );
    appendInstructionGlyphs(container, "󷏋󷖐󷘰󷎰󷗅", "instruction-tail");
    return;
  }

  if (active && gameState.phase === "discard") {
    appendInstructionGlyphs(container, "󷏆󷀩󷗅󷙁󷎰󷗅");
    return;
  }

  if (!active && gameState.lastAction?.player === playerKey) {
    appendInstructionGlyphs(container, "󷌱󷏆");
    appendInstructionGlyphs(
      container,
      gameState.lastAction.card.symbol + gameState.lastAction.card.value,
      "instruction-card",
    );
  }
}

function renderTurnInstructions(isOwnTurn, ownPlayerKey, otherPlayerKey) {
  renderPhaseInstruction(turnInstruction, isOwnTurn, ownPlayerKey);
  opponentInstruction.replaceChildren();
  if (
    isOwnTurn
    && gameState.lastAction?.player === otherPlayerKey
    && gameState.lastAction.promptVisible
  ) {
    appendInstructionGlyphs(
      opponentInstruction,
      gameState.lastAction.source === "deck"
        ? "󷌻󷏇󷗆󷏘󷗅󷏆"
        : "󷌻󷏇󷌱󷏆󷣳󷗅󷣢󷏆",
    );
    appendInstructionGlyphs(
      opponentInstruction,
      gameState.lastAction.card.symbol + gameState.lastAction.card.value,
      "instruction-card",
    );
  }
}

function renderSpectatorResults() {
  const showResults = isSpectator && gameState.gameOver;
  selfResultMark.textContent = showResults
    ? (gameState.winner === "playerOne" ? "󷚱" : "󷚲")
    : "";
  opponentResultMark.textContent = showResults
    ? (gameState.winner === "playerTwo" ? "󷚱" : "󷚲")
    : "";
  selfResultMark.classList.toggle("hidden", !showResults);
  opponentResultMark.classList.toggle("hidden", !showResults);
}

function renderActivePlayerMark(isOwnTurn, gameIsOver = false) {
  const showSelf = !gameIsOver && isOwnTurn;
  const showOpponent = !gameIsOver && !isOwnTurn;
  selfTurnMark.hidden = !showSelf;
  opponentTurnMark.hidden = !showOpponent;
  selfTurnMark.style.display = showSelf ? "block" : "none";
  opponentTurnMark.style.display = showOpponent ? "block" : "none";
}

function renderGame() {
  if (!gameState) return;
  const viewedPlayerKey = getViewedPlayerKey();
  const viewedOtherKey = viewedPlayerKey === "playerOne" ? "playerTwo" : "playerOne";
  const ownCards = gameState[viewedPlayerKey];
  const otherCards = gameState[viewedOtherKey];
  const isOwnTurn = gameState.currentPlayer === viewedPlayerKey;
  const canAct = !isSpectator && isOwnTurn;
  const didWin = !isSpectator && gameState.gameOver && gameState.winner === viewedPlayerKey;
  const didLose = !isSpectator && gameState.gameOver && gameState.winner === viewedOtherKey;
  const centerIsVisible = Boolean(gameState.lastAction) || canAct || isSpectator;
  const displayedCenter = centerIsVisible ? gameState.center : null;
  const displayedDraw = canAct && gameState.selectedSource === "deck"
    ? gameState.selected
    : null;

  renderHand(
    selfHand,
    ownCards,
    false,
    !gameState.gameOver && canAct && ["place", "discard"].includes(gameState.phase),
    [],
  );
  renderHand(
    opponentHand,
    otherCards,
    !isSpectator && !gameState.gameOver,
    false,
    isSpectator || gameState.gameOver ? [] : (gameState.revealsByPlayer?.[viewedOtherKey] ?? []),
  );
  selfHand.classList.toggle("is-turn", isOwnTurn);
  opponentHand.classList.toggle("is-turn", !isOwnTurn);
  renderActivePlayerMark(isOwnTurn, gameState.gameOver);
  renderSpectatorResults();
  room.classList.toggle("waiting-turn", !isOwnTurn);

  centerSuit.textContent = displayedCenter?.symbol ?? "";
  centerValue.textContent = displayedCenter?.value ?? "";
  drawSuit.textContent = displayedDraw?.symbol ?? "";
  drawValue.textContent = displayedDraw?.value ?? "";
  drawDeck.classList.toggle("showing-card", Boolean(displayedDraw));
  tradeCard.classList.toggle("locked-source", gameState.selectedSource === "center");
  drawDeck.classList.toggle("locked-source", gameState.selectedSource === "deck");
  tradeCard.disabled = isSpectator || gameState.gameOver || !canAct || gameState.phase !== "choose-source" || !gameState.center;
  drawDeck.disabled = isSpectator || gameState.gameOver || !canAct || gameState.phase !== "choose-source" || gameState.deck.length === 0;
  if (gameState.gameOver) {
    turnInstruction.replaceChildren();
    opponentInstruction.replaceChildren();
  } else {
    renderTurnInstructions(isOwnTurn, viewedPlayerKey, viewedOtherKey);
  }
  gameResult.textContent = didWin ? "󷚱" : (didLose ? "󷚲" : "");
  gameResult.classList.toggle("hidden", !gameState.gameOver || isSpectator);
  rematchButton.classList.toggle("hidden", !gameState.gameOver || isSpectator);
  const ownReady = !isSpectator && Boolean(gameState.rematchReady?.[getOwnPlayerKey()]);
  const otherReady = !isSpectator && Boolean(gameState.rematchReady?.[getOtherPlayerKey()]);
  rematchButton.classList.toggle("awaiting-opponent", ownReady && !otherReady);
  rematchButton.classList.toggle("opponent-ready", otherReady && !ownReady);
  renderDeckCount(scoreElement, gameState.deck.length);
  if (trackerOpen) renderCardTracker();
}

function detectSyncedWinner() {
  if (!gameState || gameState.gameOver || !gameState.lastAction?.player) return false;
  const candidate = gameState.lastAction.player;
  if (!isWinningHand(gameState[candidate])) return false;
  gameState.gameOver = true;
  gameState.winner = candidate;
  gameState.rematchReady = { playerOne: false, playerTwo: false };
  return true;
}

function makeRoomCode() {
  return Array.from({ length: 3 }, () => String(Math.floor(1 + Math.random() * 7))).join("");
}

function displayRoomCode(code) {
  return [...code].map((digit) => CARD_VALUES[Number(digit) - 1] ?? "·").join("");
}

function updateCodeDisplay(input, display) {
  const glyphs = Array.from({ length: 3 }, (_, index) => {
    const digit = input.value[index];
    return digit ? CARD_VALUES[Number(digit) - 1] : "";
  });
  [...display.children].forEach((slot, index) => {
    slot.textContent = glyphs[index];
  });
}

function updateRoomCodeDisplay() {
  updateCodeDisplay(roomInput, roomCodeDisplay);
}

function updateSpectatorCodeDisplay() {
  updateCodeDisplay(spectatorInput, spectatorCodeDisplay);
}

function showRoom(code, host, spectator = false) {
  roomCode = code;
  isHost = host;
  isSpectator = spectator;
  renderGlyphCells(roomTitle, displayRoomCode(code));
  playerOne.textContent = spectator ? "玩家 1" : (host ? "你（房主）" : "房主");
  playerTwo.textContent = spectator ? "玩家 2" : (host ? "等待玩家" : "你（玩家 2）");
  lobby.classList.add("room-live");
  leaveButton.textContent = "󷑎";
  leaveButton.setAttribute("aria-label", "退出房间");
  roomMeta.classList.remove("hidden");
  document.body.classList.add("game-active");
  tradeCard.disabled = true;
  drawDeck.disabled = true;
  setStatus(spectator ? "正在加入观战…" : (host ? "等待另一位玩家加入…" : "正在加入房间…"), false);
}

function returnToLobby() {
  cancelPendingJoin();
  setTrackerOpen(false);
  gameState = null;
  roomCode = "";
  isHost = false;
  isSpectator = false;
  createButton.disabled = false;
  roomInput.value = "";
  spectatorInput.value = "";
  updateRoomCodeDisplay();
  updateSpectatorCodeDisplay();
  setRoomNotFound(false);
  spectatorRoomNotFound.classList.add("hidden");
  lobbyMessage.textContent = "";
  lobby.classList.remove("room-live");
  roomMeta.classList.add("hidden");
  leaveButton.textContent = "󷑢";
  leaveButton.setAttribute("aria-label", "彻底退出游戏");
  playerTwo.textContent = "等待玩家";
  playerTwoState.classList.remove("online");
  renderActivePlayerMark(false, true);
  turnInstruction.textContent = "";
  opponentInstruction.textContent = "";
  gameResult.textContent = "";
  gameResult.classList.add("hidden");
  selfResultMark.textContent = "";
  opponentResultMark.textContent = "";
  selfResultMark.classList.add("hidden");
  opponentResultMark.classList.add("hidden");
  rematchButton.classList.add("hidden");
  rematchButton.classList.remove("awaiting-opponent", "opponent-ready");
  renderHand(selfHand, [], false, false);
  renderHand(opponentHand, [], true, false);
  renderDeckCount(scoreElement, 30);
  tradeCard.disabled = true;
  drawDeck.disabled = true;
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

function setRoomNotFound(visible) {
  roomNotFound.classList.toggle("hidden", !visible);
}

function cancelPendingJoin() {
  if (joinAttemptTimer) window.clearTimeout(joinAttemptTimer);
  joinAttemptTimer = null;
  pendingJoinCode = "";
  pendingJoinMode = "player";
  connection?.close();
  spectatorConnections.forEach((spectatorConnection) => spectatorConnection.close());
  spectatorConnections.clear();
  peer?.destroy();
  connection = null;
  peer = null;
}

function failPendingJoin(code) {
  if (pendingJoinCode !== code) return;
  const failedMode = pendingJoinMode;
  cancelPendingJoin();
  if (failedMode === "spectator") {
    spectatorRoomNotFound.classList.remove("hidden");
  } else {
    setRoomNotFound(true);
  }
}

function sendToSpectators(payload) {
  spectatorConnections.forEach((spectatorConnection) => {
    if (spectatorConnection.open) spectatorConnection.send(payload);
  });
}

function wireSpectatorConnection(spectatorConnection) {
  spectatorConnections.add(spectatorConnection);
  spectatorConnection.on("open", () => {
    if (gameState) spectatorConnection.send({ type: "game-state", state: gameState });
  });
  spectatorConnection.on("close", () => spectatorConnections.delete(spectatorConnection));
  spectatorConnection.on("error", () => spectatorConnections.delete(spectatorConnection));
}

function wireConnection(conn) {
  connection = conn;
  let opened = false;

  conn.on("open", () => {
    opened = true;
    if (joinAttemptTimer) window.clearTimeout(joinAttemptTimer);
    joinAttemptTimer = null;
    pendingJoinCode = "";
    setRoomNotFound(false);
    if (!isHost) showRoom(roomCode, false, isSpectator);
    setStatus(isSpectator ? "已进入观战席" : "两位玩家已连接，可以开始游戏！", true);
    if (!isSpectator) {
      playerTwo.textContent = isHost ? "玩家 2" : "你（玩家 2）";
      playerTwoState.classList.add("online");
    }
    if (isHost) {
      if (!gameState) initializeGame();
      send({ type: "game-state", state: gameState });
    }
  });

  conn.on("data", (data) => {
    if (data?.type === "game-state" && data.state) {
      gameState = data.state;
      if (isSpectator) {
        renderGame();
        return;
      }
      const detectedWinner = detectSyncedWinner();
      if (detectedWinner) {
        send({ type: "game-state", state: gameState });
      } else if (isHost) {
        sendToSpectators({ type: "game-state", state: gameState });
      }
      if (!maybeRestartGame()) renderGame();
    }
  });

  conn.on("close", () => {
    if (!opened && !isHost) {
      failPendingJoin(roomCode);
      return;
    }
    setStatus(isSpectator ? "已离开观战房间" : "另一位玩家已离开", false);
    if (!isSpectator) {
      playerTwo.textContent = "等待玩家";
      playerTwoState.classList.remove("online");
    }
  });

  conn.on("error", () => {
    if (!opened && !isHost) {
      failPendingJoin(roomCode);
      return;
    }
    setStatus("玩家连接出现问题，请刷新后重试", false);
  });
}

function send(payload) {
  if (connection?.open) connection.send(payload);
  if (isHost) sendToSpectators(payload);
}

function hostRoom() {
  cancelPendingJoin();
  createButton.disabled = true;
  lobbyMessage.textContent = "";
  const code = makeRoomCode();
  showRoom(code, true);
  peer = createPeer(`${ROOM_PREFIX}${code}`);

  peer.on("open", () => setStatus("等待另一位玩家加入…", false));
  peer.on("connection", (conn) => {
    if (conn.metadata?.role === "spectator") {
      wireSpectatorConnection(conn);
      return;
    }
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

function joinRoom(code, spectator = false) {
  const mode = spectator ? "spectator" : "player";
  if (pendingJoinCode === code && pendingJoinMode === mode) return;
  cancelPendingJoin();
  lobbyMessage.textContent = "";
  setRoomNotFound(false);
  isHost = false;
  isSpectator = spectator;
  roomCode = code;
  pendingJoinCode = code;
  pendingJoinMode = mode;
  peer = createPeer();

  peer.on("open", () => {
    const conn = peer.connect(`${ROOM_PREFIX}${code}`, {
      reliable: true,
      metadata: { role: mode },
    });
    wireConnection(conn);
    joinAttemptTimer = window.setTimeout(() => {
      if (!conn.open) failPendingJoin(code);
    }, 4500);
  });
  peer.on("error", () => failPendingJoin(code));
}

createButton.addEventListener("click", hostRoom);

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = roomInput.value.trim();
  if (!/^[1-7]{3}$/.test(code)) {
    showError("请输入三个 1 至 7 的房间数字。");
    return;
  }
  joinRoom(code);
});

spectateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = spectatorInput.value.trim();
  if (!/^[1-7]{3}$/.test(code)) {
    showError("请输入三个 1 至 7 的观战房间数字。");
    return;
  }
  joinRoom(code, true);
});

roomInput.addEventListener("input", () => {
  roomInput.value = roomInput.value.replace(/[^1-7]/g, "").slice(0, 3);
  updateRoomCodeDisplay();
  lobbyMessage.textContent = "";
  setRoomNotFound(false);
  if (pendingJoinCode && pendingJoinCode !== roomInput.value) cancelPendingJoin();
  if (roomInput.value.length === 3) joinRoom(roomInput.value);
});

spectatorInput.addEventListener("input", () => {
  spectatorInput.value = spectatorInput.value.replace(/[^1-7]/g, "").slice(0, 3);
  updateSpectatorCodeDisplay();
  lobbyMessage.textContent = "";
  spectatorRoomNotFound.classList.add("hidden");
  if (pendingJoinCode && (pendingJoinCode !== spectatorInput.value || pendingJoinMode !== "spectator")) {
    cancelPendingJoin();
  }
  if (spectatorInput.value.length === 3) joinRoom(spectatorInput.value, true);
});

updateRoomCodeDisplay();
updateSpectatorCodeDisplay();

tradeCard.addEventListener("click", () => {
  if (
    !gameState
    || gameState.currentPlayer !== getOwnPlayerKey()
    || gameState.phase !== "choose-source"
    || !gameState.center
  ) return;
  if (gameState.lastAction) gameState.lastAction.promptVisible = false;
  gameState.selected = gameState.center;
  recordSeenCards([getOwnPlayerKey()], [gameState.selected]);
  gameState.turnContext = {
    source: "center",
    sourceOwner: gameState.centerOwner,
    cardId: gameState.center.id,
    card: gameState.center,
    placedIndex: null,
  };
  gameState.center = null;
  gameState.centerOwner = null;
  gameState.selectedSource = "center";
  gameState.phase = "place";
  publishGameState();
});

drawDeck.addEventListener("click", () => {
  if (
    !gameState
    || gameState.currentPlayer !== getOwnPlayerKey()
    || gameState.phase !== "choose-source"
    || gameState.deck.length === 0
  ) return;
  if (gameState.lastAction) gameState.lastAction.promptVisible = false;
  gameState.selected = gameState.deck.shift();
  recordSeenCards([getOwnPlayerKey()], [gameState.selected]);
  gameState.turnContext = {
    source: "deck",
    sourceOwner: null,
    cardId: gameState.selected.id,
    card: gameState.selected,
    placedIndex: null,
  };
  gameState.selectedSource = "deck";
  gameState.phase = "place";
  drawDeck.classList.remove("drawing");
  void drawDeck.offsetWidth;
  drawDeck.classList.add("drawing");
  publishGameState();
});

copyButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(roomCode);
  copyButton.classList.add("copied");
  window.setTimeout(() => copyButton.classList.remove("copied"), 900);
});

rematchButton.addEventListener("click", () => {
  if (isSpectator || !gameState?.gameOver || gameState.rematchReady?.[getOwnPlayerKey()]) return;
  gameState.rematchReady[getOwnPlayerKey()] = true;
  if (!maybeRestartGame()) publishGameState();
});

trackerButton.addEventListener("click", () => setTrackerOpen(!trackerOpen));

leaveButton.addEventListener("click", () => {
  if (lobby.classList.contains("room-live")) {
    returnToLobby();
    return;
  }
  peer?.destroy();
  window.close();
  window.setTimeout(() => window.location.replace("about:blank"), 80);
});

window.addEventListener("beforeunload", () => peer?.destroy());

renderHand(selfHand, [], false, false);
renderHand(opponentHand, [], true, false);
renderDeckCount(scoreElement, 30);
renderCardTracker();

if (typeof Peer === "undefined") {
  showError("联机组件加载失败，请检查网络后刷新页面。");
  createButton.disabled = true;
}
