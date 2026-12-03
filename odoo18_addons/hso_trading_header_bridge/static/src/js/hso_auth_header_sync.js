/**
 * HSO Trading Header Auth Sync (Odoo 18 -> Odoo 19 compatible)
 * Switches the header LOG IN button into Dashboard in 0ms using the hso_logged_in cookie
 * and confirms silently against /api/auth/session-check.
 */
(function () {
  "use strict";

  function getCookie(name) {
    var prefix = name + "=";
    var parts = document.cookie ? document.cookie.split(";") : [];
    for (var i = 0; i < parts.length; i++) {
      var item = parts[i].trim();
      if (item.indexOf(prefix) === 0) {
        return decodeURIComponent(item.substring(prefix.length));
      }
    }
    return null;
  }

  function applyAuthButtonState(isAuthenticated) {
    var btn = document.getElementById("hso-smart-auth-btn");
    var label = document.getElementById("hso-smart-auth-label");
    if (!btn || !label) return;

    var loginIcon = btn.querySelector(".hso-auth-icon-login");
    var dashIcon = btn.querySelector(".hso-auth-icon-dashboard");
    var loginHref = btn.getAttribute("data-login-href") || "/desk/login";
    var dashHref = btn.getAttribute("data-dashboard-href") || "/desk/home";

    if (isAuthenticated) {
      btn.setAttribute("href", dashHref);
      btn.setAttribute("aria-label", "Dashboard");
      btn.classList.remove("is-logged-out");
      btn.classList.add("is-logged-in");
      label.textContent = "Dashboard";
      if (loginIcon) loginIcon.classList.add("d-none");
      if (dashIcon) dashIcon.classList.remove("d-none");
    } else {
      btn.setAttribute("href", loginHref);
      btn.setAttribute("aria-label", "Log In");
      btn.classList.remove("is-logged-in");
      btn.classList.add("is-logged-out");
      label.textContent = "LOG IN";
      if (loginIcon) loginIcon.classList.remove("d-none");
      if (dashIcon) dashIcon.classList.add("d-none");
    }
  }

  function syncHeaderAuth() {
    var hasFlag = getCookie("hso_logged_in") === "1";
    applyAuthButtonState(hasFlag);

    if (typeof window.fetch !== "function") return;
    window
      .fetch("/api/auth/session-check", {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json" },
      })
      .then(function (resp) {
        if (!resp.ok) return null;
        return resp.json();
      })
      .then(function (data) {
        if (data && typeof data.authenticated === "boolean") {
          applyAuthButtonState(data.authenticated);
        }
      })
      .catch(function () {
        // Keep cookie-derived visual state if backend API is temporarily unreachable
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncHeaderAuth);
  } else {
    syncHeaderAuth();
  }
})();
