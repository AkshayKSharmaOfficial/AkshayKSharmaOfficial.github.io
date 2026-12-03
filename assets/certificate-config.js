/* Public setting only. Leave empty for a same-origin Node host.
   For GitHub Pages, enter the exact approved HTTPS certificate API origin here. */
(function () {
  "use strict";
  var configuredOrigin = "";
  if (!configuredOrigin) return;
  var url = new URL(configuredOrigin);
  if (url.protocol !== "https:" || url.origin !== configuredOrigin) {
    throw new Error("Certificate API must use an exact HTTPS origin");
  }
  window.AKS_CERTIFICATE_API_ORIGIN = url.origin;
})();
