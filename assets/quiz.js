/* Quiz runner and certificate renderer. The server grades submitted answers and registers every downloadable certificate. */
(function () {
  "use strict";
  var root = document.getElementById("quiz-root");
  var DATA = window.AKS_QUIZ;
  if (!root || !DATA) return;
  var quizId = root.getAttribute("data-quiz");
  var quiz = DATA.quizzes[quizId];
  if (!quiz) return;
  if (/^daily-\d{4}-\d{2}-\d{2}$/.test(quizId)) {
    quiz = Object.assign({}, quiz, { title: quiz.title.map(function (title) {
      return title.replace(/ - \d{4}-\d{2}-\d{2}$/, "");
    }) });
  }

  function getLang() { try { return localStorage.getItem("aks-lang") || "en"; } catch (e) { return "en"; } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* bilingual snippet: pair = [english, hindi] */
  function b(pair) {
    var l = getLang();
    return '<span data-l="en"' + (l === "en" ? "" : " hidden") + ">" + esc(pair[0]) + '</span><span data-l="hi" lang="hi"' + (l === "hi" ? "" : " hidden") + ">" + esc(pair[1]) + "</span>";
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  var total = quiz.questions.length;
  var order, idx, score, answers, name, phone;
  var attempt, generation = 0, timer, pending = [], warning = "";
  var timedKey = "aks-active-timed-quiz";
  var interrupted = ["Attempt reset. Stay on this page and start again.", "प्रयास रीसेट हुआ। इसी पेज पर रहें और फिर शुरू करें।"];
  var unavailable = ["The server could not confirm your attempt. Please start again.", "सर्वर प्रयास की पुष्टि नहीं कर पाया। कृपया फिर शुरू करें।"];
  function readActive() {
    try { return JSON.parse(sessionStorage.getItem(timedKey) || "null"); } catch (e) { return null; }
  }
  function storeActive(value) {
    try {
      if (value) sessionStorage.setItem(timedKey, JSON.stringify(value));
      else sessionStorage.removeItem(timedKey);
    } catch (e) {}
  }
  function cancel(value) {
    if (value) requestCertificate({ action:"cancel", input:{ attempt:value.token, quizId:value.quizId } }, true).catch(function () {});
  }
  function invalidate() {
    if (!attempt && !readActive() && !root.querySelector("#quiz-start button:disabled")) return;
    generation++;
    clearInterval(timer);
    cancel(attempt || readActive());
    attempt = null;
    answers = [];
    pending = [];
    score = 0;
    warning = interrupted;
    showIntro();
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") invalidate(); });
  window.addEventListener("pagehide", invalidate);
  var abandoned = readActive();
  if (abandoned) { cancel(abandoned); storeActive(null); warning = interrupted; }

  /* ---------- views ---------- */
  function showIntro() {
    root.innerHTML =
      '<div class="quiz-card">' +
      '<h2>' + b(["Before you start", "शुरू करने से पहले"]) + "</h2>" +
      '<ul class="quiz-points">' +
      "<li>" + b([total + " multiple-choice questions. Pass mark: " + quiz.pass + " correct answers.", total + " बहुविकल्पीय प्रश्न। पास होने के लिए " + quiz.pass + " सही उत्तर चाहिए।"]) + "</li>" +
      "<li>" + b(["Only candidates who pass receive the CyberBharat certificate signed by Akshay Kumar Sharma.", "सिर्फ़ पास होने वालों को अक्षय कुमार शर्मा के हस्ताक्षर वाला CyberBharat सर्टिफ़िकेट मिलता है।"]) + "</li>" +
      "<li>" + b(["Your name and mobile number are saved when we issue a certificate. Verification shows the name, quiz, score and date. Your mobile number stays private.", "सर्टिफ़िकेट जारी करते समय आपका नाम और मोबाइल नंबर सेव होते हैं। सत्यापन में नाम, क्विज़, स्कोर और तारीख दिखते हैं। मोबाइल नंबर निजी रहता है।"]) + "</li>" +
      "<li>" + b(["You can retake the quiz as many times as you like.", "आप क्विज़ जितनी बार चाहें दोबारा दे सकते हैं।"]) + "</li>" +
      "</ul>" +
      '<p class="quiz-fine">' + b(["You have 10 minutes. Leaving this tab or reloading resets the attempt.", "आपके पास 10 मिनट हैं। टैब बदलने या पेज रीलोड करने पर प्रयास रीसेट होगा।"]) + '</p>' +
      (warning ? '<p class="quiz-err" role="status">' + b(warning) + '</p>' : '') +
      '<form id="quiz-start" novalidate>' +
      '<label for="quiz-name">' + b(["Your full name (printed on the certificate)", "आपका पूरा नाम (सर्टिफ़िकेट पर छपेगा)"]) + "</label>" +
      '<input id="quiz-name" type="text" maxlength="50" autocomplete="name" required>' +
      '<p class="quiz-err" id="quiz-err" role="alert" hidden>' + b(["Please enter your name (at least 2 letters).", "कृपया अपना नाम लिखें (कम से कम 2 अक्षर)।"]) + "</p>" +
      '<label for="quiz-phone">' + b(["Mobile number", "मोबाइल नंबर"]) + "</label>" +
      '<input id="quiz-phone" type="tel" inputmode="numeric" maxlength="14" autocomplete="tel-national" placeholder="10-digit mobile number" required>' +
      '<p class="quiz-err" id="quiz-err2" role="alert" hidden>' + b(["Please enter a valid 10-digit mobile number.", "कृपया सही 10 अंकों का मोबाइल नंबर लिखें।"]) + "</p>" +
      '<button class="btn btn-primary" type="submit">' + b(["Start quiz", "क्विज़ शुरू करें"]) + "</button>" +
      "</form></div>";
    var form = document.getElementById("quiz-start");
    var input = document.getElementById("quiz-name");
    var phoneInput = document.getElementById("quiz-phone");
    if (name) input.value = name;
    if (phone) phoneInput.value = phone;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value.replace(/\s+/g, " ").trim();
      var digits = phoneInput.value.replace(/[\s\-]/g, "").replace(/^(\+91|0091|91|0)(?=\d{10}$)/, "");
      var nameOk = v.length >= 2, phoneOk = /^[6-9]\d{9}$/.test(digits);
      document.getElementById("quiz-err").hidden = nameOk;
      document.getElementById("quiz-err2").hidden = phoneOk;
      if (!nameOk) { input.setAttribute("aria-invalid", "true"); input.focus(); return; }
      if (!phoneOk) { phoneInput.setAttribute("aria-invalid", "true"); phoneInput.focus(); return; }
      name = v; phone = digits;
      start(form.querySelector('button[type="submit"]'));
    });
  }

  async function start(button) {
    var current = ++generation, sent = performance.now();
    button.disabled = true;
    try {
      var reply = await requestCertificate({ action:"begin", quizId:quizId });
      var ticket = reply && reply.body;
      if (!ticket || reply.status !== 200 || typeof ticket.token !== "string" ||
          ticket.deadline - ticket.serverTime !== 600000) throw new Error("Timed attempt unavailable");
      var opened = { token:ticket.token, quizId:quizId, ends:sent + (ticket.deadline - ticket.serverTime) };
      if (current !== generation || document.visibilityState === "hidden") { cancel(opened); return; }
      attempt = opened;
      storeActive(opened);
      warning = "";
      pending = [];
      idx = 0; score = 0; answers = [];
      order = quiz.questions.map(function () { return shuffle([0, 1, 2, 3]); });
      showQuestion();
      timer = setInterval(updateTimer, 200);
    } catch (e) {
      if (current !== generation) return;
      warning = unavailable;
      showIntro();
    }
  }
  function updateTimer() {
    if (!attempt) return;
    var left = Math.max(0, Math.ceil((attempt.ends - performance.now()) / 1000));
    var clock = root.querySelector("#quiz-timer");
    if (clock) clock.textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
    if (!left) finishQuiz();
  }
  async function finishQuiz() {
    if (!attempt) return;
    var ticket = attempt, current = generation, submissions = pending;
    attempt = null;
    storeActive(null);
    clearInterval(timer);
    root.querySelectorAll("button").forEach(function (button) { button.disabled = true; });
    if (!root.querySelector("#quiz-submitting")) {
      var status = document.createElement("p");
      status.id = "quiz-submitting";
      status.className = "quiz-fine";
      status.setAttribute("role","status");
      status.innerHTML = b(["Submitting quiz…","क्विज़ जमा हो रहा है…"]);
      root.appendChild(status);
    }
    try {
      await Promise.allSettled(submissions);
      var result = await requestCertificate({ action:"issue", input:{ attempt:ticket.token, quizId:quizId, name:name, phone:phone } });
      if (current !== generation) return;
      if (!result || !result.body || (result.status !== 201 && result.status !== 422) ||
          result.body.total !== total || !Number.isInteger(result.body.score)) throw new Error("Unconfirmed result");
      score = result.body.score;
      showResult(result);
    } catch (e) {
      if (current !== generation) return;
      warning = unavailable;
      showIntro();
    }
  }

  function showQuestion() {
    var q = quiz.questions[idx];
    var opts = order[idx];
    var html =
      '<div class="quiz-card">' +
      '<div class="quiz-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + idx + '"><span class="qp-bar"></span></div>' +
      '<p class="quiz-count"><span style="float:inline-end"><span class="sr-only">' + b(["Time remaining", "शेष समय"]) + '</span><time id="quiz-timer" role="timer" aria-live="off"></time></span>' + b(["Question " + (idx + 1) + " of " + total, "प्रश्न " + (idx + 1) + " / " + total]) + "</p>" +
      '<h2 class="quiz-q" tabindex="-1">' + b(q.q) + "</h2>" +
      '<div class="quiz-opts" role="group" aria-label="Answer options">' +
      opts.map(function (o, i) {
        return '<button type="button" class="quiz-opt" data-o="' + o + '"><span class="quiz-key">' + "ABCD".charAt(i) + "</span><span>" + b(q.o[o]) + "</span></button>";
      }).join("") +
      "</div>" +
      '<div class="quiz-feedback" id="quiz-fb" aria-live="polite"></div>' +
      '<div class="quiz-actions"><button type="button" class="btn btn-primary" id="quiz-next" hidden>' +
      b([idx + 1 === total ? "See result" : "Next question", idx + 1 === total ? "परिणाम देखें" : "अगला प्रश्न"]) + "</button></div></div>";
    root.innerHTML = html;
    root.querySelector(".qp-bar").style.width = Math.round((idx / total) * 100) + "%";
    root.querySelector(".quiz-q").focus({ preventScroll: true });
    updateTimer();
    var btns = root.querySelectorAll(".quiz-opt");
    btns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!attempt || performance.now() >= attempt.ends) { finishQuiz(); return; }
        var chosen = Number(btn.getAttribute("data-o"));
        pending.push(requestCertificate({ action:"answer", input:{ attempt:attempt.token, quizId:quizId, index:idx, choice:chosen } }).catch(function () {}));
        var ok = chosen === q.a;
        if (ok) score++;
        answers.push({ chosen: chosen, ok: ok });
        btns.forEach(function (x) {
          x.disabled = true;
          var v = Number(x.getAttribute("data-o"));
          if (v === q.a) x.classList.add("is-right");
          else if (v === chosen) x.classList.add("is-wrong");
        });
        document.getElementById("quiz-fb").innerHTML =
          '<p class="' + (ok ? "fb-ok" : "fb-bad") + '"><strong>' + (ok ? b(["Correct.", "सही उत्तर।"]) : b(["Not quite.", "सही नहीं।"])) + "</strong> " + b(q.w) + "</p>";
        var next = document.getElementById("quiz-next");
        next.hidden = false;
        next.focus();
        next.addEventListener("click", function () {
          idx++;
          if (idx < total) showQuestion(); else finishQuiz();
        });
      });
    });
  }

  function reviewHtml() {
    return '<details class="quiz-review"><summary>' + b(["Review your answers", "अपने उत्तर देखें"]) + "</summary><ol>" +
      quiz.questions.map(function (q, i) {
        var a = answers[i];
        return '<li class="' + (a && a.ok ? "rv-ok" : "rv-bad") + '"><p><strong>' + b(q.q) + "</strong></p>" +
          '<p>' + b(["Correct answer: ", "सही उत्तर: "]) + b(q.o[q.a]) + "</p>" +
          (!a ? "<p>" + b(["Unanswered", "अनुत्तरित"]) + "</p>" : a.ok ? "" : "<p>" + b(["Your answer: ", "आपका उत्तर: "]) + b(q.o[a.chosen]) + "</p>") +
          "<p class=\"rv-why\">" + b(q.w) + "</p></li>";
      }).join("") + "</ol></details>";
  }

  var certData = null;
  function showResult(issued) {
    var pct = Math.round((score / total) * 100);
    var passed = score >= quiz.pass;
    var html = '<div class="quiz-card quiz-result ' + (passed ? "is-pass" : "is-fail") + '">' +
      '<p class="quiz-score">' + score + " / " + total + " <span>(" + pct + "%)</span></p>" +
      "<h2 tabindex=\"-1\" id=\"quiz-res-h\">" + (passed ? b(["Congratulations, " + name + "! You passed.", "बधाई हो, " + name + "! आप पास हो गए।"]) : b(["You did not reach the pass mark this time.", "इस बार आप पास अंक तक नहीं पहुँच पाए।"])) + "</h2>" +
      "<p>" + (passed ? b(["Your certificate will be available after server verification.", "सर्वर की जाँच के बाद आपका सर्टिफ़िकेट उपलब्ध होगा।"]) : b(["You need " + quiz.pass + " correct answers to pass. Review the answers and try again.", "पास होने के लिए " + quiz.pass + " सही उत्तर चाहिए। उत्तर देखें और दोबारा कोशिश करें।"])) + "</p>" +
      '<div class="quiz-actions">' +
      '<button type="button" class="btn ' + (passed ? "btn-outline" : "btn-primary") + '" id="quiz-retry">' + b(["Retake quiz", "क्विज़ दोबारा दें"]) + "</button>" +
      '<a class="btn btn-outline" href="/quiz/">' + b(["All quizzes", "सभी क्विज़"]) + "</a></div></div>" +
      (passed ? '<div class="quiz-card cert-card"><h2>' + b(["Your certificate", "आपका सर्टिफ़िकेट"]) + "</h2>" +
        '<p class="quiz-fine" id="cert-status" role="status">' + b(["Preparing your certificate…", "आपका सर्टिफ़िकेट तैयार हो रहा है…"]) + "</p>" +
        '<canvas id="cert-canvas" class="cert-canvas" width="3508" height="2480" role="img" hidden aria-label="Certificate of achievement for ' + esc(name) + '"></canvas>' +
        '<div class="quiz-actions" id="cert-dl" hidden><button type="button" class="btn btn-primary" id="dl-png">' + b(["Download PNG image", "PNG इमेज डाउनलोड करें"]) + "</button>" +
        '<button type="button" class="btn btn-cyan" id="dl-pdf">' + b(["Download PDF", "PDF डाउनलोड करें"]) + "</button></div>" +
        '<div id="cert-share" hidden><h3 class="quiz-share-h">' + b(["Share your achievement", "अपनी उपलब्धि शेयर करें"]) + "</h3>" +
        '<div class="quiz-actions"><button type="button" class="btn btn-outline" id="sh-wa">' + b(["Share on WhatsApp", "WhatsApp पर शेयर करें"]) + "</button>" +
        '<button type="button" class="btn btn-outline" id="sh-li">' + b(["Share on LinkedIn", "LinkedIn पर शेयर करें"]) + "</button>" +
        '<button type="button" class="btn btn-outline" id="sh-copy">' + b(["Copy link", "लिंक कॉपी करें"]) + "</button></div>" +
        '<p class="quiz-fine" id="sh-msg" role="status"></p></div>' +
        '<p class="quiz-fine">' + b(["This is an educational certificate of participation in an awareness quiz. It is not an accredited qualification.", "यह जागरूकता क्विज़ में भागीदारी का शैक्षिक सर्टिफ़िकेट है। यह कोई मान्यता प्राप्त योग्यता नहीं है।"]) + "</p></div>" : "") +
      '<div class="quiz-card">' + reviewHtml() + "</div>";
    root.innerHTML = html;
    document.getElementById("quiz-res-h").focus({ preventScroll: false });
    document.getElementById("quiz-retry").addEventListener("click", function () { showIntro(); window.scrollTo(0, 0); });
    if (passed) {
      var canvas = document.getElementById("cert-canvas");
      function prepare() {
        var status = document.getElementById("cert-status");
        status.textContent = getLang() === "hi" ? "सर्टिफ़िकेट तैयार हो रहा है…" : "Preparing your certificate…";
        Promise.resolve(issued).then(function (response) {
          if (document.getElementById("cert-canvas") !== canvas) return;
            var rec = response && response.body;
            if (!rec || response.status !== 201 || !/^AKS-\d{8}-(?:[0-9A-F]{8}|[0-9A-F]{24})$/.test(rec.id) ||
                !Number.isFinite(Date.parse(rec.date)) || rec.total !== total ||
                !Number.isInteger(rec.score) || rec.score < quiz.pass || rec.score > total) {
              if (response && response.status === 422) {
                status.innerHTML = b(["The server did not confirm a passing score. Retake the quiz to try again.", "सर्वर ने पास होने की पुष्टि नहीं की। फिर से क्विज़ दें।"]);
                return;
              }
              throw new Error("Certificate unavailable");
            }
            return requestCertificate(rec.id).then(async function (lookup) {
              if (document.getElementById("cert-canvas") !== canvas) return;
              var verified = lookup && lookup.body;
              if (lookup.status !== 200 || !verified || verified.valid !== true ||
                  verified.id !== rec.id || verified.score !== rec.score || verified.total !== rec.total ||
                  Date.parse(verified.date) !== Date.parse(rec.date)) {
                throw new Error("Certificate lookup has not confirmed registration");
              }
              certData = { name: verified.name, quiz: quiz.title[0], score: rec.score, total: rec.total, pct: Math.round(rec.score / rec.total * 100), passMark: quiz.pass, date: new Date(rec.date), id: rec.id };
              await window.AKS_renderCertificate(canvas, certData);
              if (document.getElementById("cert-canvas") !== canvas) return;
              canvas.hidden = false;
              document.getElementById("cert-dl").hidden = false;
              status.innerHTML = b(["Your certificate is registered. Anyone can check it online with its Certificate ID.", "आपका सर्टिफ़िकेट रजिस्टर हो गया है। कोई भी इसकी Certificate ID से इसे ऑनलाइन जाँच सकता है।"]);
              document.getElementById("cert-share").hidden = false;
              wireShare(certData.id);
              document.getElementById("dl-png").addEventListener("click", function () {
                canvas.toBlob(function (blob) { if (blob) save(blob, fileBase() + ".png"); }, "image/png");
              });
              document.getElementById("dl-pdf").addEventListener("click", function () {
                var jpg = dataUrlToBytes(canvas.toDataURL("image/jpeg", 0.98));
                save(new Blob([buildPdf(jpg, canvas.width, canvas.height)], { type: "application/pdf" }), fileBase() + ".pdf");
              });
            });
          })
          .catch(function () {
            if (document.getElementById("cert-canvas") !== canvas) return;
            status.innerHTML = b(["Certificate registration is unavailable. Try again before downloading.", "सर्टिफ़िकेट रजिस्ट्रेशन उपलब्ध नहीं है। डाउनलोड करने से पहले फिर कोशिश करें।"]) + " ";
            var retry = document.createElement("button");
            retry.type = "button";
            retry.className = "btn btn-outline";
            retry.innerHTML = b(["Retry registration", "रजिस्ट्रेशन फिर करें"]);
            retry.addEventListener("click", prepare);
            status.appendChild(retry);
          });
      }
      prepare();
    }
  }

  function requestCertificate(payload, keepalive) {
    return fetch("https://script.google.com/macros/s/AKfycbyVuyo9txOmlOoCPPnzcM3I1gVoQXplDb7xulTIih4G-QG8GI1j_FiaoE5anJzrQBFFXQ/exec", {
      method: "POST", body: typeof payload === "string" ? payload : JSON.stringify(payload), credentials: "omit",
      referrerPolicy: "no-referrer", cache: "no-store", keepalive: !!keepalive,
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    }).then(function (response) {
      if (!response.ok || !/^application\/json\b/i.test(response.headers.get("content-type") || "")) {
        throw new Error("Unexpected certificate response");
      }
      return response.json();
    });
  }

  /* ---------- WhatsApp / LinkedIn / copy link ---------- */
  function wireShare(verifiedId) {
    var origin = location.protocol.indexOf("http") === 0 ? location.origin : "";
    var link = origin ? origin + (verifiedId ? "/verify/?id=" + encodeURIComponent(verifiedId) : "/quiz/") : "";
    var msg = document.getElementById("sh-msg");
    function text() {
      var t = getLang() === "hi"
        ? "मैंने Akshay Kumar Sharma का साइबर जागरूकता क्विज़ \"" + quiz.title[1] + "\" पास किया और सर्टिफ़िकेट पाया!"
        : "I passed the \"" + quiz.title[0] + "\" cyber awareness quiz by Akshay Kumar Sharma and earned a certificate!";
      return link ? t + " " + link : t;
    }
    document.getElementById("sh-wa").addEventListener("click", function () {
      window.open("https://wa.me/?text=" + encodeURIComponent(text()), "_blank", "noopener,noreferrer");
    });
    document.getElementById("sh-li").addEventListener("click", function () {
      var u = link || "https://www.linkedin.com/";
      window.open("https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(u), "_blank", "noopener,noreferrer");
    });
    document.getElementById("sh-copy").addEventListener("click", function () {
      var t = text();
      function done(ok) { msg.innerHTML = ok ? b(["Copied. Paste it anywhere.", "कॉपी हो गया। कहीं भी पेस्ट करें।"]) : b(["Could not copy. Please select and copy the text manually.", "कॉपी नहीं हो पाया। कृपया टेक्स्ट खुद चुनकर कॉपी करें।"]); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(false); });
      else done(false);
    });
  }

  function fileBase() { return "certificate-" + (root.getAttribute("data-quiz")) + "-" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "participant"); }
  function save(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function dataUrlToBytes(u) {
    var bin = atob(u.split(",")[1]); var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  /* ---------- minimal one-page PDF (A4 landscape) holding the certificate JPEG ---------- */
  function buildPdf(jpg, w, h) {
    var enc = new TextEncoder(); var parts = []; var offsets = []; var pos = 0;
    function add(x) { var u = typeof x === "string" ? enc.encode(x) : x; parts.push(u); pos += u.length; }
    function obj(n, body) { offsets[n] = pos; add(n + " 0 obj\n"); if (typeof body === "string") add(body); else body(); add("\nendobj\n"); }
    var content = "q 842 0 0 595 0 0 cm /Im0 Do Q";
    add("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
    obj(4, function () {
      add("<< /Type /XObject /Subtype /Image /Width " + w + " /Height " + h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n");
      add(jpg); add("\nendstream");
    });
    obj(5, "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
    var xref = pos;
    add("xref\n0 6\n0000000000 65535 f \n");
    for (var i = 1; i <= 5; i++) add(("0000000000" + offsets[i]).slice(-10) + " 00000 n \n");
    add("trailer\n<< /Size 6 /Root 1 0 R /Info << /Title (Certificate) >> >>\nstartxref\n" + xref + "\n%%EOF");
    var out = new Uint8Array(pos); var o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }

  showIntro();
})();
