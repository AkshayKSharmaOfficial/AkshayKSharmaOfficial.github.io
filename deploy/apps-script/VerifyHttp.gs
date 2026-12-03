// Add this handler to the existing Apps Script project without replacing its other files.
function doPost(event) {
  var post = event && event.postData;
  var answer = { status: 400, body: {} };
  if (post && /^text\/plain(?:;|$)/i.test(post.type) &&
      typeof post.contents === 'string' && post.contents.length <= 4096) {
    if (post.contents.length <= 37 && /^AKS-/i.test(post.contents)) {
      answer = verifyCertificate(post.contents);
    } else {
      var request;
      try { request = JSON.parse(post.contents); } catch (error) { request = null; }
      if (request && request.action === 'begin') answer = beginAttempt(request.quizId);
      if (request && request.action === 'issue') answer = issueCertificate(request.input);
    }
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}
