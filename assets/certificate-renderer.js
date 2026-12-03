/* Shared CyberBharat artwork. Dynamic content is painted from the verified registry record. */
(function () {
  "use strict";
  var assetBase = new URL(".", document.currentScript.src);
  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("Certificate artwork did not load")); };
      img.src = url;
    });
  }
  function label(ctx, value, x, y, width, size, font, color, align) {
    ctx.textAlign = align || "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.font = font.replace("SIZE", size + "px");
    var measured = ctx.measureText(value).width;
    if (measured > width) ctx.font = font.replace("SIZE", Math.floor(size * width / measured) + "px");
    ctx.fillText(value, x, y);
  }
  function drawQr(ctx, certificateId, canvas) {
    var link = new URL("https://akshayksharmaofficial.github.io/verify/");
    link.searchParams.set("id", certificateId);
    var qr = window.qrcode(0, "M");
    qr.addData(link.href, "Byte");
    qr.make();
    var count = qr.getModuleCount(), quiet = 4;
    var scale = canvas.width / 1492;
    var moduleSize = Math.floor(153 * scale / (count + quiet * 2));
    var size = (count + quiet * 2) * moduleSize;
    var x = Math.round(1181 * scale - size / 2);
    var y = Math.round(736 * (canvas.height / 1054) - size / 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#000";
    for (var row = 0; row < count; row++) {
      for (var col = 0; col < count; col++) {
        if (qr.isDark(row, col)) ctx.fillRect(x + (col + quiet) * moduleSize, y + (row + quiet) * moduleSize, moduleSize, moduleSize);
      }
    }
  }
  window.AKS_renderCertificate = async function (canvas, data) {
    var signature = (window.AKS_SIGNATURES || {}).head;
    if (!/^data:image\//.test(signature || "") || typeof window.qrcode !== "function") {
      throw new Error("Certificate rendering assets unavailable");
    }
    var images = await Promise.all([
      loadImage(new URL("cyberbharat-template.webp", assetBase).href),
      loadImage(new URL("cyberbharat-logo.webp", assetBase).href),
      loadImage(signature)
    ]);
    if (document.fonts) await document.fonts.ready;
    var ctx = canvas.getContext("2d"), navy = "#061739", white = "#fff";
    ctx.save();
    ctx.scale(canvas.width / 1492, canvas.height / 1054);
    ctx.drawImage(images[0], 0, 0, 1492, 1054);
    ctx.drawImage(images[1], 438, 20, 157, 170);
    var sig = images[2], sigScale = Math.min(244 / sig.naturalWidth, 90 / sig.naturalHeight);
    var sw = sig.naturalWidth * sigScale, sh = sig.naturalHeight * sigScale;
    ctx.drawImage(sig, 366 - sw / 2, 706 - sh / 2, sw, sh);
    label(ctx, data.name, 746, 465, 1000, 84, "italic bold SIZE Georgia, serif", navy);
    label(ctx, data.quiz, 796, 596, 447, 38, "bold SIZE Arial, sans-serif", white);
    label(ctx, "Score: " + data.score + " / " + data.total + " (" + data.pct + "%)   |   Pass mark: " + data.passMark + " / " + data.total,
      745, 651, 540, 24, "bold SIZE Arial, sans-serif", navy);
    label(ctx, data.pct + "%", 747, 785, 101, 27, "bold SIZE Arial, sans-serif", white);
    label(ctx, new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(data.date),
      367, 913, 246, 23, "SIZE Arial, sans-serif", navy, "left");
    label(ctx, data.id, 949, 913, 414, 25, "bold SIZE Arial, sans-serif", navy, "left");
    ctx.restore();
    drawQr(ctx, data.id, canvas);
  };
})();
