import { LANGUAGES } from "./config.js";

function aceThemeFor(appTheme) {
  return appTheme === "light" ? "ace/theme/github" : "ace/theme/tomorrow_night";
}

export function createCodeEditor(hostEl, { language, value, theme, onChange }) {
  hostEl.innerHTML = "";
  const langConfig = LANGUAGES[language] || LANGUAGES.python;

  if (window.ace && typeof window.ace.edit === "function") {
    const editorDiv = document.createElement("div");
    editorDiv.style.width = "100%";
    editorDiv.style.height = "100%";
    hostEl.appendChild(editorDiv);

    const aceEditor = window.ace.edit(editorDiv);
    aceEditor.setTheme(aceThemeFor(theme));
    aceEditor.session.setMode(langConfig.aceMode);
    aceEditor.setOptions({
      fontFamily: "var(--font-mono)",
      fontSize: "13.5px",
      showPrintMargin: false,
      tabSize: 4,
      useSoftTabs: true,
      wrap: false,
    });
    aceEditor.setValue(value ?? langConfig.template, -1);

    if (typeof onChange === "function") {
      aceEditor.session.on("change", () => onChange(aceEditor.getValue()));
    }

    return {
      getValue: () => aceEditor.getValue(),
      setValue: (code) => aceEditor.setValue(code, -1),
      setLanguage: (newLang) => {
        const cfg = LANGUAGES[newLang] || LANGUAGES.python;
        aceEditor.session.setMode(cfg.aceMode);
      },
      setTheme: (newTheme) => aceEditor.setTheme(aceThemeFor(newTheme)),
      setFontSize: (px) => aceEditor.setFontSize(`${px}px`),
      resize: () => aceEditor.resize(),
      destroy: () => aceEditor.destroy(),
    };
  }

  // Fallback monospace textarea if Ace CDN is unavailable
  const textarea = document.createElement("textarea");
  textarea.className = "editor-fallback";
  textarea.spellcheck = false;
  textarea.value = value ?? langConfig.template;
  hostEl.appendChild(textarea);

  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      event.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.value = `${textarea.value.slice(0, start)}    ${textarea.value.slice(end)}`;
      textarea.selectionStart = textarea.selectionEnd = start + 4;
      if (typeof onChange === "function") onChange(textarea.value);
    }
  });

  if (typeof onChange === "function") {
    textarea.addEventListener("input", () => onChange(textarea.value));
  }

  return {
    getValue: () => textarea.value,
    setValue: (code) => {
      textarea.value = code;
    },
    setLanguage: () => {},
    setTheme: () => {},
    setFontSize: (px) => {
      textarea.style.fontSize = `${px}px`;
    },
    resize: () => {},
    destroy: () => {
      textarea.remove();
    },
  };
}
