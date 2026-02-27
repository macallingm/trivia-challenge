/*
SHORT ANSWER QUESTIONS:

•	Why do we need async/await when using fetch()?
    Answer: The fetch() function is asynchronous and returns a Promise and not the data immediately.
    We need async/await because it will allow us to wait for the Promise to resolve before proceeding.
•	What does OpenTDB response_code mean in your implementation? Explain 0 and 5.
    Answer: The response_code says the status of the API request. If value is 0, it means that
    request was successful and that the questions were returned while a value of 5 means that the limit was reached.
•	What exactly is stored under STORAGE_KEY and why is JSON used?
    Answer: Under STORAGE_KEY is an object that contains the total questions, best score and # of attempts.
    JSON is used because the localStorage only stores strings, so objects must be converted.
•	Describe what happens from clicking Start Quiz until the first question is displayed (mention the functions involved).
    Answer: When user clicks Start Quiz, the form is validated and whatever difficulty was selected is saved. Then the app
    will request a token, fetches the questions from API, and loads first question on the screen.
*/

(function () {
  "use strict";

  var ROUND = { difficulty: "easy", amount: 10 };

  var STORAGE_KEY = "lab6_trivia_best";

  var API = {
    token: "https://opentdb.com/api_token.php?command=request",
    questionsUrl: function (amount, difficulty, category, token) {
      var p = new URLSearchParams();
      p.set("amount", String(amount));
      p.set("difficulty", difficulty);
      p.set("type", "multiple");
      if (category) { p.set("category", category); }
      if (token) { p.set("token", token); }
      return "https://opentdb.com/api.php?" + p.toString();
    }
  };

  function $(id) { return document.getElementById(id); }

  var screenStart  = $("screenStart");
  var screenQuiz   = $("screenQuiz");
  var screenResult = $("screenResult");

  var nameInput      = $("name");
  var emailInput     = $("email");
  var categorySelect = $("category");
  var modeSelect     = $("mode");

  var errName  = $("errName");
  var errEmail = $("errEmail");

  var btnStart     = $("btnStart");
  var btnReset     = $("btnReset");
  var btnQuit      = $("btnQuit");
  var btnPlayAgain = $("btnPlayAgain");
  var btnHome      = $("btnHome");

  var progressBox = $("progressBox");

  var quizTitle    = $("quizTitle");
  var scoreEl      = $("score");
  var qNumEl       = $("qNum");
  var qTotalEl     = $("qTotal");
  var questionText = $("questionText");
  var choicesBox   = $("choices");

  var loadingBox  = $("loadingBox");
  var apiErrorBox = $("apiErrorBox");

  var resultTitle = $("resultTitle");
  var resultText  = $("resultText");
  var reviewBox   = $("reviewBox");

  var state = {
    player: { name: "", email: "", category: "", mode: "easy" },
    token: null,
    questions: [],
    idx: 0,
    score: 0
  };

  function show(el) { el.classList.remove("hidden"); }
  function hide(el) { el.classList.add("hidden"); }

  function showOnly(which) {
    hide(screenStart);
    hide(screenQuiz);
    hide(screenResult);
    show(which);
  }

  function setLoading(on) {
    if (on) { show(loadingBox); }
    else { hide(loadingBox); }
  }

  function setApiError(msg) {
    if (!msg) {
      apiErrorBox.textContent = "";
      hide(apiErrorBox);
      return;
    }
    apiErrorBox.textContent = msg;
    show(apiErrorBox);
  }

  function decodeHTMLEntities(s) {
    var t = document.createElement("textarea");
    t.innerHTML = s;
    return t.value;
  }

  function shuffle(arr) {
    var a = arr.slice();
    var i, j, tmp;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  // ======================================================
  // TODO #1 (Ch 9): Form validation
  // ======================================================
  function validateStartForm() {
    errName.textContent = "";
    errEmail.textContent = "";

    var nameVal = nameInput.value.trim();
    var emailVal = emailInput.value.trim();
    var ok = true;

    if (nameVal.length < 2 || nameVal.length > 30) {
      errName.textContent = "Name must be 2–30 characters.";
      ok = false;
    }

    var emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
    if (!emailPattern.test(emailVal)) {
      errEmail.textContent = "Please enter a valid email (example: a@b.com).";
      ok = false;
    }

    return ok;
  }

  // ======================================================
  // TODO #2 (Ch 10): Load best score from localStorage
  // ======================================================
  function loadProgress() {
    var fallback = { bestScore: 0, bestTotal: 0, attempts: 0 };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { return fallback; }

      var data = JSON.parse(raw);
      if (!data || typeof data !== "object") { return fallback; }

      var hasNums =
        typeof data.bestScore === "number" &&
        typeof data.bestTotal === "number" &&
        typeof data.attempts === "number";

      if (!hasNums) { return fallback; }

      return data;
    } catch (e) {
      return fallback;
    }
  }

  // ======================================================
  // TODO #3 (Ch 10): Save best score to localStorage
  // ======================================================
  function saveProgress(obj) {
    try {
      var json = JSON.stringify(obj);
      localStorage.setItem(STORAGE_KEY, json);
    } catch (e) {
      // If storage fails (e.g., quota), ignore for this lab.
    }
  }

  // ======================================================
  // TODO #4 (Ch 10): Request a token from OpenTDB
  // ======================================================
  async function getToken() {
    var res = await fetch(API.token);
    if (!res.ok) {
      throw new Error("Token request failed (HTTP " + res.status + ").");
    }

    var data = await res.json();
    if (!data || typeof data.token !== "string" || !data.token) {
      throw new Error("Token request did not return a valid token.");
    }

    return data.token;
  }

  // ======================================================
  // TODO #5 (Ch 10): Fetch questions for the round
  // ======================================================
  async function fetchQuestions(cfg) {
    var url = API.questionsUrl(cfg.amount, cfg.difficulty, state.player.category, state.token);
    var res = await fetch(url);
    if (!res.ok) {
      throw new Error("Question request failed (HTTP " + res.status + ").");
    }

    var data = await res.json();
    var code = typeof data.response_code === "number" ? data.response_code : -1;

    if (code === 0 && Array.isArray(data.results)) {
      return data.results;
    }
    if (code === 5) {
      throw new Error("OpenTDB rate limit reached. Please try again in a moment.");
    }

    throw new Error("OpenTDB returned error code " + code + ".");
  }

  function renderBest() {
    var p = loadProgress();
    var bestScore = (p && typeof p.bestScore === "number") ? p.bestScore : 0;
    var bestTotal = (p && typeof p.bestTotal === "number") ? p.bestTotal : 0;
    var attempts  = (p && typeof p.attempts  === "number") ? p.attempts  : 0;

    if (bestTotal > 0) {
      progressBox.textContent = "Best score: " + bestScore + "/" + bestTotal + " • Attempts: " + attempts;
    } else {
      progressBox.textContent = "Best score: none yet • Attempts: " + attempts;
    }
  }

  function startFromForm() {
    state.player.name = nameInput.value.trim();
    state.player.email = emailInput.value.trim();
    state.player.category = categorySelect.value;
    state.player.mode = modeSelect.value;
  }

  function beginRound() {
    state.questions = [];
    state.idx = 0;
    state.score = 0;

    scoreEl.textContent = "0";
    qNumEl.textContent = "1";
    qTotalEl.textContent = String(ROUND.amount);
    setApiError(null);
  }

  function renderQuestion() {
    var q = state.questions[state.idx];

    quizTitle.textContent = "Trivia Round (" + ROUND.difficulty + ")";

    qTotalEl.textContent = String(ROUND.amount);
    qNumEl.textContent = String(state.idx + 1);

    questionText.textContent = q.question;
    choicesBox.innerHTML = "";

    var i;
    for (i = 0; i < q.choices.length; i++) {
      (function (choiceText) {
        var btn = document.createElement("button");
        btn.className = "choiceBtn";
        btn.textContent = choiceText;

        btn.addEventListener("click", function () {
          handleAnswer(choiceText);
        });

        choicesBox.appendChild(btn);
      })(q.choices[i]);
    }
  }

  function handleAnswer(choiceText) {
    var q = state.questions[state.idx];

    // --------------------------------------------
    // Task E (Answer Review) — Save the user's choice
    // --------------------------------------------
    q.userChoice = choiceText;

    if (choiceText === q.correct) {
      state.score = state.score + 1;
      scoreEl.textContent = String(state.score);
    }

    state.idx = state.idx + 1;

    if (state.idx >= ROUND.amount) {
      finishRound();
    } else {
      renderQuestion();
    }
  }

  function finishRound() {
    showOnly(screenResult);

    resultTitle.textContent = "Result";
    resultText.textContent = state.player.name + ", your score is " + state.score + "/" + ROUND.amount + ".";

    // --------------------------------------------
    // Task E (Answer Review)
    // --------------------------------------------
    var lines = [];
    lines.push("Answer Review (Your answer vs Correct answer):");
    lines.push("");

    var i;
    for (i = 0; i < state.questions.length; i++) {
      var qq = state.questions[i];
      lines.push((i + 1) + ") " + qq.question);

      var yourAns = qq.userChoice || "(no answer)";
      var ok = (yourAns === qq.correct);
      var mark = ok ? "✓" : "✗";

      lines.push("  Your answer: " + yourAns + "  " + mark);
      lines.push("  Correct: " + qq.correct);

      lines.push("");
    }

    reviewBox.textContent = lines.join("\n");

    var p = loadProgress();
    var attempts = (p && typeof p.attempts === "number") ? p.attempts : 0;
    attempts = attempts + 1;

    var bestScore = (p && typeof p.bestScore === "number") ? p.bestScore : 0;
    var bestTotal = (p && typeof p.bestTotal === "number") ? p.bestTotal : 0;

    if (bestTotal === 0 || state.score > bestScore) {
      saveProgress({ bestScore: state.score, bestTotal: ROUND.amount, attempts: attempts });
    } else {
      saveProgress({ bestScore: bestScore, bestTotal: bestTotal, attempts: attempts });
    }

    renderBest();
  }

  async function runRoundFlow() {
    if (!validateStartForm()) { return; }

    startFromForm();

    // --------------------------------------------------
    // Task D (Difficulty selection) 
    // --------------------------------------------------
    // Set ROUND.difficulty based on the dropdown selection (state.player.mode).
    ROUND.difficulty = state.player.mode;

    beginRound();
    showOnly(screenQuiz);

    try {
      setLoading(true);

      if (!state.token) {
        state.token = await getToken();
      }

      var raw = await fetchQuestions(ROUND);

      state.questions = [];
      var i;
      for (i = 0; i < raw.length; i++) {
        var item = raw[i];

        var correct = decodeHTMLEntities(item.correct_answer);

        var incorrect = [];
        var k;
        for (k = 0; k < item.incorrect_answers.length; k++) {
          incorrect.push(decodeHTMLEntities(item.incorrect_answers[k]));
        }

        var choices = shuffle([correct].concat(incorrect));

        state.questions.push({
          question: decodeHTMLEntities(item.question),
          correct: correct,
          choices: choices
        });
      }

      setLoading(false);
      renderQuestion();

    } catch (e) {
      setLoading(false);
      setApiError(e.message || "Network / API error.");
    }
  }

  btnStart.addEventListener("click", function () {
    runRoundFlow();
  });

  btnReset.addEventListener("click", function () {
    localStorage.removeItem(STORAGE_KEY);
    renderBest();
    alert("Best score reset.");
  });

  btnQuit.addEventListener("click", function () {
    showOnly(screenStart);
  });

  btnPlayAgain.addEventListener("click", function () {
    runRoundFlow();
  });

  btnHome.addEventListener("click", function () {
    showOnly(screenStart);
  });

  renderBest();
  showOnly(screenStart);

})();

