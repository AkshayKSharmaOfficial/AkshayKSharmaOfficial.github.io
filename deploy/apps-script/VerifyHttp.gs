// Add this handler to the existing Apps Script project without replacing its other files.
function doPost(event) {
  var post = event && event.postData;
  var answer = { status: 400, body: {} };
  if (post && /^text\/plain(?:;|$)/i.test(post.type) && typeof post.contents === 'string' && post.contents.length <= 37) {
    answer = verifyCertificate(post.contents);
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}
