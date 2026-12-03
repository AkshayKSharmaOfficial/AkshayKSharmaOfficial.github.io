(function () {
  "use strict";
  var attempt;
  function invoke(method, value) {
    return new Promise(function (resolve, reject) {
      google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[method](value);
    });
  }
  window.AKS_begin = function (quizId) {
    attempt = invoke("beginAttempt", quizId).catch(function () { return null; });
  };
  window.AKS_rpc = async function (path, options) {
    var answer;
    if (path === "/api/certificate") {
      var request = JSON.parse(options.body);
      var signed = await attempt;
      if (!signed || signed.status !== 200) throw new Error("Attempt unavailable");
      delete request.attemptId;
      request.attempt = signed.body.token;
      answer = await invoke("issueCertificate", request);
    } else {
      answer = await invoke("verifyCertificate", decodeURIComponent(path.split("?id=")[1]));
    }
    return {
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      json: async function () { return answer.body; }
    };
  };
})();
