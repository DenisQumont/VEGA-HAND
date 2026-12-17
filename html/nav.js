(function () {
  if (window.top !== window) {
    window.top.location.replace(window.location.href);
    return;
  }

  if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      for (var i = 0; i < regs.length; i++) regs[i].unregister();
    }).catch(function () {});
  }

  var APP_VERSION = "1.0.1";

  var ROUTES = {
    "Главная": "ProfileHandShacke.html",
    "Контакты": "Contact.html",
    "Мониторинг": "Monitor.html",
    "Настройки": "Setting.html",
    "О системе": "InfoSystem.html",
    "Сохраненные пинкоды": "SavedPins.html",
    "Лицензионные соглашения": "License.html",
    "Сервисный режим": "Service.html",
    "Карта схватов": "GripMap.html",
    "Добавить схват": "AddGrip.html",
    "Добавить протез": "AddProfile.html",
    "Расширенные настройки": "AdvancedSettings.html",
    "Дополнительные функции": "AdvancedSettings.html"
  };

  function normalize(value) {
    return (value || "").replace(/\s+/g, " ").trim();
  }

  function prosthesisConnected() {
    return !!(phoneServer && phoneServer.connected) || !!bleState.connected;
  }

  function savedPin() {
    try {
      var pin = String(localStorage.getItem("vega-pin") || "");
      return /^\d{4,8}$/.test(pin) ? pin : "";
    } catch (e) { return ""; }
  }

  function pinHint() {
    var pin = savedPin();
    if (pin) return "Если система спросит PIN, введите " + pin + ".";
    return "Если система спросит PIN, введите PIN протеза. Заводской PIN — 123456, если его не меняли.";
  }

  function paintSavedPin(pin) {
    var input = document.getElementById("vega-pin-input");
    var shown = document.getElementById("vega-pin-saved");
    if (input) {
      input.value = pin;
      if (pin) input.setAttribute("value", pin);
      else input.removeAttribute("value");
    }
    if (shown) {
      shown.textContent = pin || "не сохранён";
      shown.style.letterSpacing = pin ? "0.18rem" : "0";
      shown.style.fontSize = pin ? "1.5rem" : "1rem";
    }
  }

  function mountSavedPins() {
    if (!document.getElementById("vega-pin-input") && !document.getElementById("vega-pin-saved")) return;
    paintSavedPin(savedPin());
    var button = document.querySelector("[data-vega-pin-save]");
    if (!button || button.dataset.vegaBound) return;
    button.dataset.vegaBound = "1";
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      saveSavedPin();
    });
  }

  function saveSavedPin() {
    var input = document.getElementById("vega-pin-input");
    if (!input) return;
    var pin = String(input.value || "").replace(/\D/g, "");
    if (!/^\d{4,8}$/.test(pin)) {
      toast("PIN — от 4 до 8 цифр");
      return;
    }
    try { localStorage.setItem("vega-pin", pin); }
    catch (e) {
      toast("Браузер не сохранил PIN");
      return;
    }
    paintSavedPin(pin);
    toast("PIN сохранён", 1800);
  }

  function forgetPhone() {
    try {
      localStorage.removeItem("vega-prosthesis");
      localStorage.removeItem("vega-ble");
      localStorage.removeItem("vega-device-id");
      localStorage.removeItem("vega-device-name");
    } catch (e) {}
  }

  var leaving = false;

  function go(file) {
    if (file === "ProfileHandShacke.html" && !prosthesisConnected()) file = "AddProfile.html";
    if ((file === "Monitor.html" || file === "Service.html") && !prosthesisConnected()) {
      toast("Сначала подключите протез", 4000);
      return;
    }
    if (window.parent !== window) {
      window.parent.postMessage({ type: "vega-nav", file: file }, "*");
      return;
    }
    showPage(file);
  }

  var bleState = { connected: false, bridge: false, mode: "", k1: 1, k2: 1, error: null };
  var localSocket = null;
  var pendingMode = "";
  var editingSensor = "";

  function phoneLink() {
    try { return localStorage.getItem("vega-ble") === "phone"; }
    catch (e) { return false; }
  }

  function bleRequest(payload) {
    if (phoneLink() || payload && payload.cmd === "phone") {
      handlePhone(payload);
      return;
    }
    if (window.parent !== window) {
      window.parent.postMessage({ type: "vega-ble", payload: payload }, "*");
      return;
    }
    if (!localSocket || localSocket.readyState !== 1) {
      var url = (location.protocol === "https:" ? "wss://" : "ws://") + location.hostname + ":8092";
      localSocket = new WebSocket(url);
      localSocket.addEventListener("message", function (event) {
        onBleEvent(JSON.parse(event.data));
      });
      localSocket.addEventListener("open", function () {
        localSocket.send(JSON.stringify(payload));
      });
      localSocket.addEventListener("close", function () {
        onBleEvent({ event: "status", bridge: false, connected: false, reason: "disconnect" });
      });
      return;
    }
    localSocket.send(JSON.stringify(payload));
  }

  function toast(text, ms) {
    if (!text) return;
    var el = document.getElementById("vega-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "vega-toast";
      el.style.cssText = "position:fixed;left:50%;bottom:5.6rem;transform:translateX(-50%);width:18.5rem;padding:0.75rem 0.9rem;border-radius:0.75rem;background:#222;color:#fff;font-family:Roboto-Medium,sans-serif;font-size:0.8125rem;line-height:1.15rem;z-index:8;display:none;text-align:center;";
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.display = "block";
    window.clearTimeout(el._timer);
    if (ms !== 0) el._timer = window.setTimeout(function () { el.style.display = "none"; }, ms || 3600);
  }

  function hideToast() {
    var el = document.getElementById("vega-toast");
    if (!el) return;
    window.clearTimeout(el._timer);
    el.style.display = "none";
  }

  function copyClinicMap() {
    var url = "https://yandex.ru/maps/-/CXrjJT3H";
    function done() { toast("Ссылка скопирована", 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url, done); });
      return;
    }
    fallbackCopy(url, done);
  }

  function fallbackCopy(url, done) {
    var input = document.createElement("textarea");
    input.value = url;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.left = "-9999px";
    document.body.appendChild(input);
    input.select();
    var copied = false;
    try { copied = document.execCommand("copy"); } catch (e) { copied = false; }
    document.body.removeChild(input);
    if (copied) done();
    else toast(url);
  }

  function paintText(id, value) {
    var node = document.getElementById(id);
    if (!node || value == null || value === "") return;
    node.textContent = value;
  }

  function paintStatusDot(id, color) {
    var dot = document.getElementById(id);
    if (!dot) return;
    dot.style.backgroundImage = "none";
    dot.style.backgroundColor = color;
    dot.style.borderRadius = "50%";
  }

  function linkStatus() {
    if (!bleState.connected) return { text: "Нет связи", color: "rgb(180,180,180)", btn: "rgb(149,154,157)" };
    if (bleState.prosthesisState === 0) return { text: "Заблокирован", color: "rgb(214,40,40)", btn: "rgb(214,40,40)" };
    return { text: "Подключен", color: "rgb(13,199,54)", btn: "rgb(55,90,118)" };
  }

  var BATTERY_IDS = ["34_171", "34_478", "34_444", "35_714", "34_821", "34_696", "35_304"];
  var DIS_STATUS_BTNS = ["34_451", "34_417", "35_687", "35_277", "35_523", "34_669"];
  var DIS_STATUS_LABELS = ["34_452", "34_418", "35_688", "35_278", "35_524", "34_670"];
  var DEVICE_NAME_IDS = ["34_170", "34_483", "34_825", "34_701", "34_449"];
  var STATUS_TEXT_IDS = ["34_173_0", "34_481", "34_447", "34_823", "34_699"];
  var STATUS_DOT_IDS = ["34_174", "34_482", "34_824", "34_700"];

  function paintBattery() {
    var text = bleState.battery != null ? bleState.battery + "%" : "";
    var seen = {};
    BATTERY_IDS.forEach(function (id) {
      if (seen[id]) return;
      seen[id] = 1;
      var node = document.getElementById(id);
      if (!node) return;
      node.textContent = text;
      node.style.visibility = bleState.battery != null ? "visible" : "hidden";
    });
  }

  function paintDisStatusButton() {
    var connected = !!bleState.connected;
    DIS_STATUS_BTNS.forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      btn.style.backgroundColor = connected ? "rgb(55,90,118)" : "rgb(149,154,157)";
      btn.style.cursor = connected ? "pointer" : "default";
      btn.setAttribute("data-vega-dis-status", "1");
    });
    DIS_STATUS_LABELS.forEach(function (id) {
      paintText(id, "Отключить");
    });
  }

  function syncGripMapRing() {
    var canvas = document.getElementById("vega-map-canvas");
    if (!canvas) return;
    var w = canvas.offsetWidth || 0;
    if (w > 0) {
      canvas.style.setProperty("--gm-ring", Math.max(3, Math.round(w * 16 / 1430)) + "px");
    }
  }

  function paintGripMap() {
    syncGripMapRing();
    var active = bleState.grip;
    var nodes = document.querySelectorAll("[data-vega-map-circle]");
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var on = active != null && String(active) === node.getAttribute("data-vega-map-circle");
      if (node.classList) node.classList.toggle("is-active", on);
      var rings = node.querySelectorAll("circle");
      var ring = rings[rings.length - 1];
      if (!ring) continue;
      ring.setAttribute("stroke", on ? "#ff7a00" : "#000000");
      ring.setAttribute("stroke-width", on ? "16" : "6");
    }
  }

  function paintGripInfo() {
    paintGripMap();
    if (bleState.grip == null) return;
    var gripLabel = bleState.gripName || ("Схват " + bleState.grip);
    var gripName = document.getElementById("34_230_0_1");
    if (gripName) {
      gripName.textContent = "Активный схват: " + gripLabel;
      gripName.style.fontSize = "";
      gripName.style.letterSpacing = "";
      gripName.style.whiteSpace = "nowrap";
      gripName.style.display = "inline-block";
      gripName.style.transformOrigin = "left center";
      gripName.style.transform = "none";
      var gripLine = gripName.parentElement;
      if (gripLine) {
        gripLine.style.whiteSpace = "nowrap";
        gripLine.style.overflow = "hidden";
        gripLine.style.maxWidth = "100%";
      }
      window.requestAnimationFrame(function () {
        if (!gripName.isConnected) return;
        var avail = (gripLine && gripLine.clientWidth) || 0;
        var need = gripName.scrollWidth;
        if (avail > 0 && need > avail) {
          gripName.style.transform = "scaleX(" + (avail / need) + ")";
        }
      });
    }
    paintText("34_230_1_1", "Номер схвата: " + bleState.grip);
    var monitorGrip = document.getElementById("34_826");
    if (monitorGrip) {
      monitorGrip.style.whiteSpace = "nowrap";
      monitorGrip.style.overflow = "hidden";
      monitorGrip.style.textOverflow = "ellipsis";
      monitorGrip.style.transform = "none";
      monitorGrip.style.zIndex = "5";
      monitorGrip.style.fontSize = "0.9375rem";
      monitorGrip.style.lineHeight = "1.125rem";
      monitorGrip.style.fontFamily = "Roboto-Medium,sans-serif";
      monitorGrip.style.fontWeight = "500";
      monitorGrip.textContent = "Схват №: " + bleState.grip;
    }
  }

  function paintMonitorTabBar() {
    var bar = document.getElementById("34_758");
    if (!bar) return;
    bar.style.zIndex = "30";
    bar.style.backgroundColor = "#fefefe";
    bar.style.paddingBottom = "env(safe-area-inset-bottom, 0px)";
    bar.style.boxSizing = "content-box";
    var fill = bar.firstElementChild;
    if (fill) {
      fill.style.backgroundColor = "#fefefe";
      fill.style.height = "4.25rem";
    }
  }

  function paintLink() {
    var status = linkStatus();
    STATUS_TEXT_IDS.forEach(function (id) { paintText(id, status.text); });
    STATUS_DOT_IDS.forEach(function (id) { paintStatusDot(id, status.color); });
    paintDisStatusButton();
    paintBattery();
    if (bleState.deviceName) {
      DEVICE_NAME_IDS.forEach(function (id) { paintText(id, bleState.deviceName); });
    }
    paintGripInfo();
    paintLockedNav();
    paintAppVersion();
    var trigger = document.getElementById("34_815");
    if (trigger) {
      trigger.style.backgroundImage = "none";
      trigger.style.backgroundColor = bleState.trigger ? "rgb(55,90,118)" : "rgb(180,180,180)";
      trigger.style.borderRadius = "50%";
    }
    paintText("34_462", bleState.manufacturer);
    var serial = document.getElementById("34_465");
    if (serial && bleState.serial) {
      serial.textContent = bleState.serial;
      serial.style.width = "11.5rem";
      serial.style.left = "auto";
      serial.style.right = "0";
    }
    paintText("34_468", bleState.hardware);
    paintText("34_471", bleState.software);
    paintText("34_474", bleState.firmware);
  }

  function paintAppVersion() {
    paintText("34_224", "VEGA ToolHand v" + APP_VERSION);
    paintText("34_401", "VEGA ToolHand v" + APP_VERSION);
    paintText("35_649", "v" + APP_VERSION);
  }

  function paintLockedNav() {
    var locked = !prosthesisConnected();
    var nodes = document.querySelectorAll("p");
    for (var i = 0; i < nodes.length; i++) {
      var label = normalize(nodes[i].textContent);
      if (label !== "Мониторинг" && label !== "Сервисный режим") continue;
      var shell = nodes[i];
      while (shell && shell !== document.body) {
        var style = shell.getAttribute("style") || "";
        var tab = label === "Мониторинг" && (style.indexOf("height: 3.625rem") !== -1 || (shell.classList && shell.classList.contains("tab")));
        var service = label === "Сервисный режим" && (shell.id === "39_1" || style.indexOf("height: 3.3125rem") !== -1 && style.indexOf("width: 13.3125rem") !== -1);
        if (tab || service || (label === "Сервисный режим" && shell.id === "39_1")) {
          shell.style.opacity = locked ? "0.4" : "";
          shell.style.filter = locked ? "grayscale(0.4)" : "";
          break;
        }
        shell = shell.parentElement;
      }
    }
  }

  function ensureDevicePicker() {
    var dialog = document.getElementById("vega-devices");
    if (dialog) return dialog;
    dialog = document.createElement("div");
    dialog.id = "vega-devices";
    dialog.style.cssText = "display:none;width:22.5rem;max-height:28rem;overflow:auto;position:fixed;left:0;right:0;margin:0 auto;bottom:4.5rem;border-radius:0.875rem 0.875rem 0 0;background:#fefefe;box-shadow:0 -0.125rem 0.375rem rgba(0,0,0,.25);z-index:6;padding:1.25rem 1.25rem 1.5rem;";
    dialog.innerHTML = '<p data-vega-device-title style="margin:0 0 0.35rem;font-family:Roboto-Bold,sans-serif;font-weight:700;font-size:1.375rem;color:#222;">Протезы рядом</p><p data-vega-device-note style="margin:0 0 0.9rem;font-family:Roboto-Regular,sans-serif;font-size:0.875rem;color:#666;">Поиск</p><div data-vega-device-list></div>';
    document.body.appendChild(dialog);
    return dialog;
  }

  function renderDevices(devices) {
    var dialog = ensureDevicePicker();
    var note = dialog.querySelector("[data-vega-device-note]");
    var list = dialog.querySelector("[data-vega-device-list]");
    list.innerHTML = "";
    if (!devices || !devices.length) {
      note.textContent = bleState.bridge ? "Протезы не найдены. Включите протез и повторите поиск." : "Мост BLE не запущен. На компьютере выполните: python bridge/serve.py";
      return;
    }
    note.textContent = "Выберите протез для подключения";
    devices.forEach(function (device) {
      var button = document.createElement("button");
      button.type = "button";
      button.setAttribute("data-vega-address", device.address);
      button.textContent = device.name + (device.rssi != null ? "  " + device.rssi + " dBm" : "");
      button.style.cssText = "display:block;width:100%;margin:0 0 0.5rem;padding:0.85rem 1rem;border:0.125rem solid #000;border-radius:0.75rem;background:#fff;font-family:Roboto-Medium,sans-serif;font-size:0.875rem;text-align:left;cursor:pointer;";
      button.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        note.textContent = "Подключение к " + device.name + "…";
        bleRequest({ cmd: "connect", address: device.address });
      });
      list.appendChild(button);
    });
  }

  var PHONE_SERVICE = "55865178-6434-3234-1251-136459739abb";
  var PHONE_OUTPUT = "55865178-6434-3234-1251-13645973aa01";
  var PHONE_INPUT = "55865178-6434-3234-1251-13645973aa02";
  var PHONE_MYO_READ = "55865178-6434-3234-1251-13645973aa03";
  var PHONE_MYO_WRITE = "55865178-6434-3234-1251-13645973aa04";
  var PHONE_SERIAL = "55865178-6434-3234-1251-13645973aa07";
  var PHONE_GRIPS = ["Раскрытая ладонь", "Нейтральный схват", "Силовой схват", "Кулачный схват", "Схват удержания чашки", "Удерживающий схват", "Цилиндрический схват", "Плоская ладонь", "Схват для нажатия", "Указательный жест", "Схват удержания карты", "Трехпалый щепоть", "Двухпалый щепоть", "Боковой схват", "Закрытый схват", "Пользовательский схват №1", "Пользовательский схват №2"];
  var UNKNOWN_GRIP = "Неизвестный схват";
  var GRIP_PRESETS = [
    { name: "Коза", photo: "Custom1", bg: "rgb(248,251,250)", aspect: 0.751, frameSize: "auto 165%", framePos: "61% 62%", speed: [0, 5, 5, 0, 0, 0], pos: [-5, 5, 5, -5, -5, -5] },
    { name: "Закрытая коза", photo: "Custom2", bg: "rgb(250,253,252)", aspect: 0.751, frameSize: "auto 150%", framePos: "49% 46%", speed: [5, 0, 0, 5, 0, 5], pos: [-5, 5, 5, -5, -5, 5] },
    { name: "Джамбо", photo: "Custom3", bg: "rgb(248,250,249)", aspect: 0.751, frameSize: "auto 149%", framePos: "61% 54%", speed: [5, 0, 0, 0, 0, 5], pos: [-5, 5, 5, 5, -5, -5] },
    { name: "Быстрый щепоть", photo: "Custom4", bg: "rgb(250,253,252)", aspect: 0.751, frameSize: "auto 173%", framePos: "46% 55%", speed: [0, 0, 0, 5, 0, 5], pos: [-5, -5, -5, -5, 5, -5] },
    { name: "Жест \"Скидыщ\"", photo: "Custom5", bg: "rgb(243,246,245)", aspect: 0.751, frameSize: "auto 172%", framePos: "50% 70%", speed: [5, 0, 0, 0, 0, 0], pos: [-5, -5, -5, -5, 5, 5] },
    { name: "Жест \"Класс\"", photo: "Custom6", bg: "rgb(248,250,249)", aspect: 0.751, frameSize: "auto 150%", framePos: "54% 64%", speed: [0, 0, 0, 0, 0, 5], pos: [5, 5, 5, 5, -5, 5] },
    { name: "Жест \"Ножницы\"", photo: "Custom7", bg: "rgb(235,240,238)", aspect: 0.751, frameSize: "auto 164%", framePos: "43% 55%", speed: [0, 0, 5, 5, 0, 0], pos: [5, 5, -5, -5, 5, 5] },
    { name: "Жест \"Салют\"", photo: "Custom8", bg: "rgb(237,241,240)", aspect: 0.751, frameSize: "auto 169%", framePos: "49% 63%", speed: [0, 5, 5, 5, 0, 0], pos: [5, -5, -5, -5, 5, 5] },
    { name: "Жест \"Дуля\"", photo: "Custom9", bg: "rgb(236,241,239)", aspect: 0.751, frameSize: "auto 181%", framePos: "53% 66%", speed: [5, 5, 5, 5, 0, 0], pos: [-5, -5, -5, -5, 5, 5] },
    { name: "Доп. щепоть", photo: "Custom10", bg: "rgb(250,252,251)", aspect: 0.751, frameSize: "auto 151%", framePos: "46% 51%", speed: [0, 0, 5, 5, 0, 5], pos: [5, 5, -5, -5, 5, -5] },
    { name: "Жест \"Три\"", photo: "Custom11", bg: "rgb(250,254,253)", aspect: 0.751, frameSize: "auto 164%", framePos: "68% 59%", speed: [5, 0, 0, 0, 0, 5], pos: [-5, -5, -5, -5, -5, -5] },
    { name: "Пассивный хват", photo: "Custom12", bg: "rgb(250,254,253)", aspect: 0.751, frameSize: "auto 164%", framePos: "68% 59%", speed: [5, 5, 0, 0, 0, 5], pos: [-5, -5, -5, -5, -5, -5] },
    { name: "Звонок", photo: "Custom13", bg: "rgb(229,233,232)", aspect: 0.751, frameSize: "auto 163%", framePos: "56% 58%", speed: [0, 5, 5, 5, 0, -5], pos: [-5, -5, -5, -5, -5, 5] }
  ];
  var PHONE_MYO_KEYS = ["dir_treshold", "TrigPercentTreshold", "TriggerBlocks", "TrigTresholdHigh", "TrigTresholdLow", "DifTriggerPlus", "DifTriggerMinus", "TrigDelayMax", "DifTrDelayMinus", "DifMovePlus", "DifMoveMinus", "MoveTresholdHigh", "MoveBlocks", "dead_Zone_Myo1", "dead_Zone_Myo2"];
  var phoneServer = null;
  var phoneInput = null;
  var phoneMyoRead = null;
  var phoneMyoWrite = null;
  var phoneTelemetry = null;
  var phoneJob = null;
  var phoneBusy = false;
  var resumeLock = null;

  function phoneErrorText(code) {
    var names = { 1: "Нет связи с контроллером протеза", 2: "Нет связи BLE", 6: "Неисправность аккумулятора", 7: "Неисправность миодатчика 1", 8: "Неисправность миодатчика 2", 84: "Неисправны оба миодатчика" };
    if (!code) return "";
    return names[code] || ("Код ошибки " + code);
  }

  function unpackPhone(view) {
    if (!view || view.byteLength !== 62) return null;
    var grip = view.getUint8(1);
    var error = view.getUint8(2);
    var secure = view.getUint8(61);
    return {
      state: view.getUint8(0),
      grip: grip,
      gripName: PHONE_GRIPS[grip] || ("Схват " + grip),
      error: error,
      errorText: phoneErrorText(error),
      myoMode: view.getInt8(3),
      trigger: view.getUint8(4),
      custom1Speed: [0, 1, 2, 3, 4, 5].map(function (i) { return view.getInt8(11 + i); }),
      custom1Pos: [0, 1, 2, 3, 4, 5].map(function (i) { return view.getInt8(17 + i); }),
      custom2Speed: [0, 1, 2, 3, 4, 5].map(function (i) { return view.getInt8(23 + i); }),
      custom2Pos: [0, 1, 2, 3, 4, 5].map(function (i) { return view.getInt8(29 + i); }),
      myo1: view.getUint16(35, true),
      myo2: view.getUint16(37, true),
      vbat: view.getUint16(51, true),
      k1: Math.round(view.getFloat32(53, true) * 10) / 10,
      k2: Math.round(view.getFloat32(57, true) * 10) / 10,
      connectionMode: secure,
      mode: secure ? "user" : "service",
      lowBattery: view.getUint8(0) === 0x28
    };
  }

  function adcToMyoVolt(adc) {
    if (adc == null || isNaN(adc)) return null;
    var volts = adc * 3.3 * 7.1 / (4.7 * 4095);
    if (volts > 5) volts = 5;
    return volts;
  }

  function adcToCellVolt(adc) {
    if (adc == null || isNaN(adc)) return null;
    return adc * 3.3 * 14.7 / (4.7 * 4095) + 0.15;
  }

  function packPhoneInput(state, source, k1, k2) {
    source = source || {};
    var view = new DataView(new ArrayBuffer(41));
    var coefficient1 = Math.round(Number(k1 == null ? (source.k1 == null ? 1 : source.k1) : k1) * 10) / 10;
    var coefficient2 = Math.round(Number(k2 == null ? (source.k2 == null ? 1 : source.k2) : k2) * 10) / 10;
    if (coefficient1 < 0 || coefficient1 > 5 || coefficient2 < 0 || coefficient2 > 5) throw new Error("Коэффициент миодатчика должен быть от 0.0 до 5.0");
    view.setUint8(0, state & 255);
    view.setUint8(1, (source.grip || 0) & 255);
    view.setInt8(2, source.myoMode || 0);
    var lists = [source.custom1Speed, source.custom1Pos, source.custom2Speed, source.custom2Pos];
    var offset = 9;
    lists.forEach(function (list) {
      for (var i = 0; i < 6; i++) {
        var finger = list && list.length > i && list[i] != null ? Number(list[i]) : 0;
        view.setInt8(offset + i, isNaN(finger) ? 0 : finger);
      }
      offset += 6;
    });
    view.setFloat32(33, coefficient1, true);
    view.setFloat32(37, coefficient2, true);
    return view.buffer;
  }

  function packMyoRoleCommand() {
    var view = new DataView(new ArrayBuffer(41));
    view.setUint8(0, 0x32);
    return view.buffer;
  }

  function packBleDisconCommand() {
    var view = new DataView(new ArrayBuffer(41));
    view.setUint8(0, 0x29);
    return view.buffer;
  }

  function packPhoneMyo(values) {
    var defaults = { dir_treshold: 105, TrigPercentTreshold: 2, TriggerBlocks: 50, TrigTresholdHigh: 945, TrigTresholdLow: 819, DifTriggerPlus: 50, DifTriggerMinus: 6, TrigDelayMax: 945, DifTrDelayMinus: 1, DifMovePlus: 3, DifMoveMinus: 2, MoveTresholdHigh: 315, MoveBlocks: 20, dead_Zone_Myo1: 250, dead_Zone_Myo2: 250 };
    var view = new DataView(new ArrayBuffer(30));
    PHONE_MYO_KEYS.forEach(function (key, index) {
      var number = parseInt(values && values[key] != null ? values[key] : defaults[key], 10);
      if (isNaN(number) || number < 0 || number > 65535) throw new Error("Значение вне диапазона 0...65535");
      view.setUint16(index * 2, number, true);
    });
    return view.buffer;
  }

  function phoneWait(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  function phoneFailText(error) {
    var name = error && error.name || "";
    var message = error && error.message || "";
    if (name === "NetworkError" || name === "NotSupportedError" || name === "NotFoundError") {
      return "Телефон не смог подключиться. Если появится запрос PIN, введите PIN протеза. " + pinHint();
    }
    return message || name || "Не удалось подключиться к протезу";
  }

  function isPickerCancel(error) {
    if (error == null) return true;
    var name = String(error.name || "");
    var message = String(error.message || error.reason || error || "");
    if (name === "AbortError" || name === "NotFoundError") return true;
    // Bluefy / WebKit иногда отдают отмену без стандартного name.
    if (/abort|cancel|dismiss|отмен|choos|no device|user denied|not found|closed/i.test(message)) return true;
    if (error.code === 8 || error.code === 20) return true;
    return false;
  }

  function onPhoneDrop() {
    if (leaving || phoneBusy) return;
    phoneServer = null;
    phoneInput = null;
    phoneMyoRead = null;
    phoneMyoWrite = null;
    phoneTelemetry = null;
    bleState.battery = null; bleState.vbat = null;
    try {
      localStorage.removeItem("vega-prosthesis");
      localStorage.removeItem("vega-ble");
      localStorage.removeItem("vega-device-id");
    } catch (e) {}
    onBleEvent({ event: "status", bridge: "phone", connected: false, reason: "disconnect" });
  }

  function writePhoneAck(char, data) {
    if (!char) return Promise.reject(new Error("Протез не подключён"));
    var write = char.writeValue || char.writeValueWithoutResponse;
    if (!write) return Promise.reject(new Error("Протез не подключён"));
    return gattCall(function () { return write.call(char, data); });
  }

  function waitForPhoneDrop(ms) {
    return new Promise(function (resolve) {
      var device = window.__vegaBleDevice;
      if (!device || !device.gatt || !device.gatt.connected) {
        resolve(true);
        return;
      }
      var settled = false;
      function done(dropped) {
        if (settled) return;
        settled = true;
        device.removeEventListener("gattserverdisconnected", onDrop);
        window.clearTimeout(timer);
        resolve(!!dropped);
      }
      function onDrop() { done(true); }
      device.addEventListener("gattserverdisconnected", onDrop);
      var timer = window.setTimeout(function () { done(false); }, ms);
    });
  }

  function finishPhoneDisconnect() {
    phoneServer = null;
    phoneInput = null;
    phoneMyoRead = null;
    phoneMyoWrite = null;
    phoneTelemetry = null;
    bleState.battery = null;
    bleState.vbat = null;
    forgetPhone();
    onBleEvent({ event: "status", bridge: "phone", connected: false, reason: "disconnect" });
    toast("Протез отключён", 3500);
    window.setTimeout(function () { phoneBusy = false; }, 500);
  }

  function disconnectProsthesis() {
    hideOverlays();
    if (phoneBusy) return;
    var device = window.__vegaBleDevice;
    var gattUp = !!(device && device.gatt && device.gatt.connected && phoneInput);
    if (!gattUp) {
      if (bleState.connected) bleRequest({ cmd: "disconnect" });
      phoneBusy = true;
      finishPhoneDisconnect();
      return;
    }
    phoneBusy = true;
    var writeDone = false;
    function afterDisconWrite() {
      waitForPhoneDrop(1200).then(function (dropped) {
        if (!dropped) {
          try {
            if (device.gatt && device.gatt.connected) device.gatt.disconnect();
          } catch (e) {}
        }
        finishPhoneDisconnect();
      });
    }
    var writeTimer = window.setTimeout(function () {
      if (writeDone) return;
      writeDone = true;
      afterDisconWrite();
    }, 800);
    writePhoneAck(phoneInput, packBleDisconCommand()).then(function () {
      if (writeDone) return;
      writeDone = true;
      window.clearTimeout(writeTimer);
      afterDisconWrite();
    }, function () {
      if (writeDone) return;
      writeDone = true;
      window.clearTimeout(writeTimer);
      afterDisconWrite();
    });
  }

  function connectPhone(device, reason) {
    if (phoneJob) return phoneJob;
    bleState.battery = null; bleState.vbat = null;
    paintBattery();
    window.__vegaBleDevice = device;
    phoneJob = device.gatt.connect().then(function (server) {
      phoneServer = server;
      device.ongattserverdisconnected = onPhoneDrop;
      return server.getPrimaryService(PHONE_SERVICE);
    }).then(function (service) {
      function takeChar(uuid) {
        return gattCall(function () { return service.getCharacteristic(uuid); }).catch(function () { return null; });
      }
      return takeChar(PHONE_OUTPUT).then(function (output) {
        if (!output) throw new Error("Протез не отдал канал телеметрии");
        return takeChar(PHONE_INPUT).then(function (input) {
          return takeChar(PHONE_MYO_READ).then(function (myoRead) {
            return takeChar(PHONE_MYO_WRITE).then(function (myoWrite) {
              return takeChar(PHONE_SERIAL).then(function (serial) {
                return [output, input, myoRead, myoWrite, serial];
              });
            });
          });
        });
      });
    }).then(function (chars) {
      phoneInput = chars[1];
      phoneMyoRead = chars[2];
      phoneMyoWrite = chars[3];
      chars[0].addEventListener("characteristicvaluechanged", function (event) {
        var packet = unpackPhone(event.target.value);
        if (!packet) return;
        phoneTelemetry = packet;
        var message = { event: "telemetry", bridge: "phone" };
        Object.keys(packet).forEach(function (key) { message[key] = packet[key]; });
        onBleEvent(message);
      });
      return chars[0].startNotifications().then(function () {
        onBleEvent({
          event: "status",
          bridge: "phone",
          connected: true,
          reason: reason || "hello",
          name: device.name || "",
          mode: phoneTelemetry ? phoneTelemetry.mode : ""
        });
        loadPhoneProfile(chars[4]);
      });
    }).then(function () {
      phoneJob = null;
    }, function (error) {
      phoneJob = null;
      throw error;
    });
    return phoneJob;
  }

  function gattCall(fn) {
    try {
      return Promise.resolve().then(fn);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  function decodeBleText(view) {
    if (!view) return "";
    try {
      var bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
      return new TextDecoder("utf-8").decode(bytes).replace(/\0[\s\S]*/, "").trim();
    } catch (error) {
      return "";
    }
  }

  function readPhoneBattery() {
    if (!phoneServer || !phoneServer.connected) return Promise.resolve();
    return gattCall(function () {
      return phoneServer.getPrimaryService("0000180f-0000-1000-8000-00805f9b34fb");
    }).then(function (service) {
      return service.getCharacteristic("00002a19-0000-1000-8000-00805f9b34fb");
    }).then(function (char) {
      return char.readValue();
    }).then(function (view) {
      if (view) onBleEvent({ event: "info", bridge: "phone", battery: view.getUint8(0) });
    }).catch(function () {});
  }

  function loadPhoneProfile(serialChar) {
    var fields = [
      ["00002a29-0000-1000-8000-00805f9b34fb", "manufacturer"],
      ["00002a27-0000-1000-8000-00805f9b34fb", "hardware"],
      ["00002a28-0000-1000-8000-00805f9b34fb", "software"],
      ["00002a26-0000-1000-8000-00805f9b34fb", "firmware"]
    ];
    function stillUp() {
      return !!(phoneServer && phoneServer.connected);
    }
    // Заряд читаем сразу — не ждём DIS/serial.
    var chain = readPhoneBattery();
    if (serialChar) {
      chain = chain.then(function () {
        if (!stillUp()) return;
        return gattCall(function () { return serialChar.readValue(); }).then(function (view) {
          var text = decodeBleText(view);
          if (text) onBleEvent({ event: "info", bridge: "phone", serial: text });
        });
      }).catch(function () {});
    }
    fields.forEach(function (pair) {
      chain = chain.then(function () {
        if (!stillUp()) return;
        return gattCall(function () { return phoneServer.getPrimaryService("0000180a-0000-1000-8000-00805f9b34fb"); }).then(function (service) {
          return service.getCharacteristic(pair[0]);
        }).then(function (char) {
          return char.readValue();
        }).then(function (view) {
          var text = decodeBleText(view);
          if (!text) return;
          var message = { event: "info", bridge: "phone" };
          message[pair[1]] = text;
          onBleEvent(message);
        });
      }).catch(function () {});
    });
  }

  function findPhoneDevice(attempt) {
    var id = "";
    try { id = localStorage.getItem("vega-device-id") || ""; } catch (e) {}
    return navigator.bluetooth.getDevices().then(function (devices) {
      var device = null;
      for (var i = 0; i < devices.length; i++) {
        if (!id || devices[i].id === id) { device = devices[i]; break; }
      }
      if (device || attempt >= 5) return device;
      return phoneWait(400).then(function () { return findPhoneDevice(attempt + 1); });
    });
  }

  function connectWithRetry(device, left) {
    phoneBusy = true;
    return connectPhone(device, "hello").then(function () {
      phoneBusy = false;
    }, function (error) {
      if (left <= 1) {
        phoneBusy = false;
        throw error;
      }
      return phoneWait(800).then(function () { return connectWithRetry(device, left - 1); });
    });
  }

  function resumePhone() {
    if (phoneServer && phoneServer.connected) {
      paintLink();
      if (screenName === "AddProfile.html") go("ProfileHandShacke.html");
      return;
    }
    if (!navigator.bluetooth || !navigator.bluetooth.getDevices) {
      forgetPhone();
      if (screenName === "ProfileHandShacke.html") go("AddProfile.html");
      return;
    }
    if (resumeLock) return;
    var name = "протезу";
    try { name = localStorage.getItem("vega-device-name") || name; } catch (e) {}
    toast("Подключение к " + name + "… " + pinHint(), 0);
    resumeLock = findPhoneDevice(0).then(function (device) {
      if (!device) throw new Error("Телефон не запомнил выбранный протез. Выберите его ещё раз.");
      return connectWithRetry(device, 4);
    }).then(function () {
      hideToast();
      if (screenName === "AddProfile.html") go("ProfileHandShacke.html");
    }, function (error) {
      var text = phoneFailText(error);
      try { sessionStorage.setItem("vega-ble-error", text); } catch (e) {}
      forgetPhone();
      if (screenName === "ProfileHandShacke.html") go("AddProfile.html");
      else toast(text, 12000);
    });
    resumeLock.then(function () { resumeLock = null; }, function () { resumeLock = null; });
  }

  function writePhone(char, data) {
    if (!char) return Promise.reject(new Error("Протез не подключён"));
    if (char.writeValueWithoutResponse) return char.writeValueWithoutResponse(data);
    return char.writeValue(data);
  }

  function readPhoneMyo() {
    if (!phoneMyoRead) {
      onBleEvent({ event: "error", message: "Протез не отдал тонкие настройки миодатчиков" });
      return Promise.resolve();
    }
    return phoneMyoRead.readValue().then(function (view) {
      if (view.byteLength !== 30) throw new Error("Настройки миодатчиков должны быть 30 байт");
      var values = {};
      PHONE_MYO_KEYS.forEach(function (key, index) { values[key] = view.getUint16(index * 2, true); });
      onBleEvent({ event: "myo", values: values });
    });
  }

  function handlePhone(payload) {
    var command = payload && payload.cmd;
    if (command === "hello" || command === "phone") {
      resumePhone();
      return;
    }
    if (!phoneServer || !phoneServer.connected) {
      toast("Протез не подключён");
      return;
    }
    var job = Promise.resolve();
    if (command === "mode") {
      var code = payload.mode === "service" ? 0x21 : 0x22;
      job = writePhone(phoneInput, packPhoneInput(code, phoneTelemetry)).then(function () {
        onBleEvent({ event: "mode", message: "Команда отправлена. Протез перезагрузит BLE, связь может прерваться." });
      });
    } else if (command === "read_myo") {
      job = readPhoneMyo();
    } else if (command === "write_myo") {
      job = writePhone(phoneInput, packPhoneInput(0x31, phoneTelemetry)).then(function () {
        return writePhone(phoneMyoWrite, packPhoneMyo(payload.values));
      }).then(function () {
        onBleEvent({ event: "myo", written: true });
      });
    } else if (command === "myo_role") {
      job = writePhone(phoneInput, packMyoRoleCommand());
    } else if (command === "load_grips") {
      var gripSource = {};
      if (phoneTelemetry) {
        Object.keys(phoneTelemetry).forEach(function (key) { gripSource[key] = phoneTelemetry[key]; });
      }
      gripSource.custom1Speed = payload.custom1Speed;
      gripSource.custom1Pos = payload.custom1Pos;
      gripSource.custom2Speed = payload.custom2Speed;
      gripSource.custom2Pos = payload.custom2Pos;
      gripSource.k1 = bleState.k1;
      gripSource.k2 = bleState.k2;
      job = writePhone(phoneInput, packPhoneInput(0x20, gripSource)).then(function () {
        bleState.custom1Speed = payload.custom1Speed.slice();
        bleState.custom1Pos = payload.custom1Pos.slice();
        bleState.custom2Speed = payload.custom2Speed.slice();
        bleState.custom2Pos = payload.custom2Pos.slice();
        if (phoneTelemetry) {
          phoneTelemetry.custom1Speed = bleState.custom1Speed.slice();
          phoneTelemetry.custom1Pos = bleState.custom1Pos.slice();
          phoneTelemetry.custom2Speed = bleState.custom2Speed.slice();
          phoneTelemetry.custom2Pos = bleState.custom2Pos.slice();
        }
        onBleEvent({ event: "grips", message: "Схваты отправлены на протез" });
      });
    } else if (command === "set_k") {
      var k1 = payload.k1;
      var k2 = payload.k2;
      if (phoneTelemetry) {
        if (k1 == null) k1 = phoneTelemetry.k1;
        if (k2 == null) k2 = phoneTelemetry.k2;
      }
      if (Number(payload.sensor) === 1) k1 = payload.value;
      if (Number(payload.sensor) === 2) k2 = payload.value;
      job = writePhone(phoneInput, packPhoneInput(0x24, phoneTelemetry, k1, k2)).then(function () {
        onBleEvent({ event: "k", k1: k1, k2: k2 });
      });
    }
    job.catch(function (error) {
      onBleEvent({ event: "error", message: error && error.message ? error.message : "Ошибка BLE" });
    });
  }

  function dropPhoneLinkQuiet() {
    phoneBusy = true;
    try {
      if (window.__vegaBleDevice && window.__vegaBleDevice.gatt && window.__vegaBleDevice.gatt.connected) {
        window.__vegaBleDevice.gatt.disconnect();
      }
    } catch (e) {}
    phoneServer = null;
    phoneInput = null;
    phoneMyoRead = null;
    phoneMyoWrite = null;
    phoneTelemetry = null;
    phoneJob = null;
    bleState.battery = null; bleState.vbat = null;
    phoneBusy = false;
  }

  function openProsthesisChooser() {
    hideOverlays();
    if (navigator.bluetooth && navigator.bluetooth.requestDevice) {
      openDevicePicker();
      return;
    }
    var dialog = ensureDevicePicker();
    dialog.style.display = "block";
    dialog.style.position = "fixed";
    dialog.style.zIndex = "50";
    scrim.style.display = "block";
    scrim.style.zIndex = "40";
    bleRequest({ cmd: "hello" });
  }

  function openDevicePicker() {
    pendingMode = "";
    editingSensor = "";
    if (window.top !== window) {
      window.top.location.replace(window.location.href);
      return;
    }
    if (!navigator.bluetooth || !navigator.bluetooth.requestDevice) {
      toast("На iPhone откройте эту страницу в Bluefy. В остальных телефонах нужен Chrome.", 12000);
      return;
    }
    var services = [
      PHONE_SERVICE,
      "0000180f-0000-1000-8000-00805f9b34fb",
      "0000180a-0000-1000-8000-00805f9b34fb"
    ];
    var iphone = /iPhone|iPad|Bluefy/i.test(navigator.userAgent || "");
    var options = iphone
      ? { acceptAllDevices: true, optionalServices: services }
      : { filters: [{ namePrefix: "VEGA" }], optionalServices: services };
    var request;
    try {
      request = navigator.bluetooth.requestDevice(options);
    } catch (error) {
      if (isPickerCancel(error)) {
        toast("Подключение нового протеза отменено", 4000);
        return;
      }
      toast(phoneFailText(error), 12000);
      return;
    }
    request.then(function (device) {
      var currentId = window.__vegaBleDevice && window.__vegaBleDevice.id;
      if (phoneServer && phoneServer.connected && currentId && currentId === device.id) {
        hideToast();
        go("ProfileHandShacke.html");
        return;
      }
      toast("Подключение к " + (device.name || "протезу") + "…", 0);
      // Рвём старое соединение только после выбора нового устройства.
      if (phoneServer && phoneServer.connected) dropPhoneLinkQuiet();
      return connectPhone(device, "hello").then(function () {
        try {
          localStorage.setItem("vega-device-id", device.id);
          localStorage.setItem("vega-device-name", device.name || "VEGA");
          localStorage.setItem("vega-ble", "phone");
          localStorage.setItem("vega-prosthesis", "1");
        } catch (e) {}
        hideToast();
        go("ProfileHandShacke.html");
      }, function (error) {
        hideToast();
        toast(phoneFailText(error), 12000);
      });
    }, function (error) {
      // Только отмена/закрытие системного выбора устройства.
      hideToast();
      toast("Подключение нового протеза отменено", 4000);
    });
  }

  function confirmMode(mode) {
    pendingMode = mode;
    editingSensor = "";
    var service = mode === "service";
    var dialog = openStub(
      service ? "Сервисный режим протеза" : "Пользовательский режим",
      service ? "Протез перейдёт в сервисный режим и перезагрузит BLE. Телефонное подключение при этом разорвётся." : "Протез вернётся в пользовательский режим и перезагрузит BLE.",
      "",
      "Отправить",
      "Подтвердите переключение",
      ""
    );
    var box = dialog.querySelector("[data-vega-stub-box]");
    if (box) box.style.display = "none";
  }

  function onBleEvent(payload) {
    if (!payload || !payload.event) return;
    if (payload.event === "status") {
      if (payload.bridge !== "phone" && phoneLink()) return;
      var formWasOpen = !!bleState.connected && bleState.mode === "service";
      bleState.connected = !!payload.connected;
      bleState.bridge = !!payload.bridge;
      if (payload.mode) bleState.mode = payload.mode;
      var formOpen = !!bleState.connected && bleState.mode === "service";
      if (payload.mode || formOpen !== formWasOpen) {
        paintModeToggle();
        if (formOpen !== formWasOpen) layoutService();
      }
      if (payload.name) bleState.deviceName = payload.name;
      try {
        if (payload.connected) localStorage.setItem("vega-prosthesis", "1");
        else if (payload.reason === "disconnect") localStorage.removeItem("vega-prosthesis");
      } catch (e) {}
      if (!payload.connected) {
        bleState.battery = null;
        bleState.vbat = null;
        bleState.custom1Speed = null;
        bleState.custom1Pos = null;
        bleState.custom2Speed = null;
        bleState.custom2Pos = null;
      }
      paintLink();
      if (payload.connected) hideToast();
      if (!payload.connected && payload.reason === "disconnect" && screenName === "ProfileHandShacke.html") {
        go("AddProfile.html");
      }
      if (payload.reason === "hello" && !payload.bridge) {
        var note = document.querySelector("#vega-devices [data-vega-device-note]");
        if (note && document.getElementById("vega-devices").style.display !== "none") {
          note.textContent = "Мост BLE не запущен. На компьютере выполните: python bridge/serve.py";
        }
      }
      return;
    }
    if (payload.event === "devices") {
      bleState.bridge = true;
      renderDevices(payload.devices || []);
      return;
    }
    if (payload.event === "telemetry") {
      var formWasOpen = !!bleState.connected && bleState.mode === "service";
      bleState.connected = true;
      var previousMode = bleState.mode;
      bleState.mode = payload.mode || bleState.mode;
      if (bleState.mode !== previousMode || prosthesisServiceMode() !== formWasOpen) {
        paintModeToggle();
        layoutService();
      }
      if (payload.k1 != null) bleState.k1 = payload.k1;
      if (payload.k2 != null) bleState.k2 = payload.k2;
      if (payload.custom1Speed) bleState.custom1Speed = payload.custom1Speed.slice();
      if (payload.custom1Pos) bleState.custom1Pos = payload.custom1Pos.slice();
      if (payload.custom2Speed) bleState.custom2Speed = payload.custom2Speed.slice();
      if (payload.custom2Pos) bleState.custom2Pos = payload.custom2Pos.slice();
      paintMonitorSensitivity();
      if (payload.state != null) bleState.prosthesisState = payload.state;
      if (payload.grip != null) {
        bleState.grip = payload.grip;
        bleState.gripName = payload.gripName;
      }
      bleState.trigger = payload.trigger;
      if (payload.myo1 != null) bleState.myo1 = payload.myo1;
      if (payload.myo2 != null) bleState.myo2 = payload.myo2;
      if (payload.myoMode != null) {
        bleState.myoMode = payload.myoMode;
        paintMyoRoles();
      }
      if (payload.vbat != null) bleState.vbat = payload.vbat;
      if (payload.error !== bleState.error) {
        bleState.error = payload.error;
        if (payload.errorText) toast(payload.errorText);
      }
      if (payload.lowBattery && !bleState.lowBattery) toast("Протез разряжен", 8000);
      var connecting = document.getElementById("vega-toast");
      if (connecting && connecting.textContent.indexOf("Подключение") === 0) hideToast();
      bleState.lowBattery = !!payload.lowBattery;
      pushChartSample(payload);
      paintMonitorReadouts();
      paintLink();
      return;
    }
    if (payload.event === "info") {
      if (payload.serial) bleState.serial = payload.serial;
      if (payload.firmware) bleState.firmware = payload.firmware;
      if (payload.hardware) bleState.hardware = payload.hardware;
      if (payload.software) bleState.software = payload.software;
      if (payload.manufacturer) bleState.manufacturer = payload.manufacturer;
      if (payload.name) bleState.deviceName = payload.name;
      if (payload.battery != null) {
        bleState.battery = payload.battery;
        pushChartSample({});
        paintMonitorReadouts();
      }
      paintLink();
      return;
    }
    if (payload.event === "myo" && payload.values && !payload.written) {
      try { sessionStorage.setItem("vega-myo-advanced", JSON.stringify(payload.values)); } catch (e) {}
      if (typeof paintParamValues === "function") paintParamValues();
      toast("Настройки миодатчиков прочитаны с протеза");
      return;
    }
    if (payload.event === "myo" && payload.written) {
      toast("Настройки миодатчиков отправлены");
      window.setTimeout(function () { bleRequest({ cmd: "read_myo" }); }, 500);
      return;
    }
    if (payload.event === "mode") {
      toast(payload.message || "Режим отправлен");
      return;
    }
    if (payload.event === "grips") {
      if (payload.custom1Speed) bleState.custom1Speed = payload.custom1Speed.slice();
      if (payload.custom1Pos) bleState.custom1Pos = payload.custom1Pos.slice();
      if (payload.custom2Speed) bleState.custom2Speed = payload.custom2Speed.slice();
      if (payload.custom2Pos) bleState.custom2Pos = payload.custom2Pos.slice();
      toast(payload.message || "Схваты отправлены на протез");
      return;
    }
    if (payload.event === "k") {
      bleState.k1 = payload.k1;
      bleState.k2 = payload.k2;
      paintMonitorSensitivity();
      toast("Коэффициент миодатчика отправлен");
      return;
    }
    if (payload.event === "error") toast(payload.message || "Ошибка BLE");
  }

  window.addEventListener("message", function (event) {
    if (!event.data || event.data.type !== "vega-ble-event") return;
    onBleEvent(event.data.payload);
  });

  var sheets = [];
  var valueDialog = null;

  function ensureRoot() {
    var root = document.getElementById("vega-root");
    if (root) return root;
    root = document.createElement("div");
    root.id = "vega-root";
    var pending = Array.prototype.slice.call(document.body.childNodes);
    document.body.appendChild(root);
    pending.forEach(function (node) {
      if (node.tagName === "SCRIPT") return;
      root.appendChild(node);
    });
    return root;
  }

  function sheetTitle(el) {
    var text = el.textContent || "";
    if (text.indexOf("Список устройств") !== -1 && text.indexOf("Доступные") !== -1) return "Список устройств";
    if (text.indexOf("Информация об устройстве") !== -1) return "Информация об устройстве";
    return "";
  }

  function collectSheets() {
    var stale = document.body.querySelectorAll("[data-vega-sheet]");
    for (var s = 0; s < stale.length; s++) {
      if (stale[s].parentElement === document.body) stale[s].parentElement.removeChild(stale[s]);
    }
    var scope = document.getElementById("vega-root") || document;
    sheets = Array.prototype.filter.call(scope.querySelectorAll("div"), function (el) {
      var style = el.getAttribute("style") || "";
      var hit = style.indexOf("41.25rem") !== -1 && style.indexOf("bottom: 0") !== -1;
      if (!hit) return false;
      var title = sheetTitle(el);
      if (!title) return false;
      el.setAttribute("data-vega-sheet", title);
      return true;
    });
    valueDialog = Array.prototype.filter.call(scope.querySelectorAll("div"), function (el) {
      var style = el.getAttribute("style") || "";
      return style.indexOf("display: none") !== -1 && (el.textContent || "").indexOf("Чувствительность MYO") !== -1;
    })[0] || null;
  }

  ensureRoot();
  collectSheets();

  var scrim = document.createElement("div");
  scrim.setAttribute("data-vega-scrim", "1");
  scrim.style.cssText = "display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:40;";
  document.body.appendChild(scrim);

  var stubDialog = null;
  var overlayScrollLock = null;

  function findTabBars() {
    var bars = [];
    var nodes = document.querySelectorAll("div");
    for (var i = 0; i < nodes.length; i++) {
      var style = nodes[i].getAttribute("style") || "";
      if (style.indexOf("position: fixed") === -1 && style.indexOf("position:fixed") === -1) continue;
      if (style.indexOf("bottom: 0") === -1 && style.indexOf("bottom:0") === -1) continue;
      if (style.indexOf("height: 4.25rem") === -1) continue;
      bars.push(nodes[i]);
    }
    return bars;
  }

  function setTabBarsHidden(hidden) {
    findTabBars().forEach(function (bar) {
      if (hidden) {
        if (!bar.dataset.vegaPrevVis) bar.dataset.vegaPrevVis = bar.style.visibility || "";
        if (!bar.dataset.vegaPrevDisp) bar.dataset.vegaPrevDisp = bar.style.display || "";
        bar.style.visibility = "hidden";
        bar.style.pointerEvents = "none";
      } else {
        bar.style.visibility = bar.dataset.vegaPrevVis || "";
        bar.style.display = bar.dataset.vegaPrevDisp || "";
        bar.style.pointerEvents = "";
        delete bar.dataset.vegaPrevVis;
        delete bar.dataset.vegaPrevDisp;
      }
    });
  }

  var restoringOverlayScroll = false;

  function restoreOverlayScroll() {
    if (!overlayScrollLock || restoringOverlayScroll) return;
    if (document.body.style.position !== "fixed") return;
    var y = overlayScrollLock.y || 0;
    var top = "-" + y + "px";
    if (document.body.style.top !== top) document.body.style.top = top;
    var view = window.visualViewport;
    var panned = view && Math.abs(view.offsetTop || 0) > 1;
    var moved = (window.pageYOffset || 0) !== 0 || (document.documentElement.scrollTop || 0) !== 0 || panned;
    if (!moved) return;
    restoringOverlayScroll = true;
    if (panned) window.scrollBy(0, -view.offsetTop);
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    restoringOverlayScroll = false;
  }

  function bindOverlayScrollGuard() {
    if (window.__vegaOverlayScrollGuard) return;
    window.__vegaOverlayScrollGuard = true;
    function guard() {
      if (overlayScrollLock) restoreOverlayScroll();
    }
    window.addEventListener("scroll", guard, true);
    document.addEventListener("scroll", guard, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("scroll", guard);
      window.visualViewport.addEventListener("resize", guard);
    }
  }

  function focusNoScroll(field, select) {
    if (!field) return;
    try { field.focus({ preventScroll: true }); } catch (e) { try { field.focus(); } catch (e2) {} }
    if (select) {
      try { field.setSelectionRange(0, field.value.length); } catch (e3) {}
    }
    restoreOverlayScroll();
    window.requestAnimationFrame(restoreOverlayScroll);
    [40, 120, 280, 500].forEach(function (ms) {
      window.setTimeout(restoreOverlayScroll, ms);
    });
  }

  function lockOverlayScroll() {
    if (overlayScrollLock) return;
    var y = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
    overlayScrollLock = { y: y };
    bindOverlayScrollGuard();
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = "-" + y + "px";
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
  }

  function unlockOverlayScroll() {
    if (!overlayScrollLock) return;
    var y = overlayScrollLock.y || 0;
    overlayScrollLock = null;
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    window.scrollTo(0, y);
  }

  function placeStubInViewport(dialog) {
    if (!dialog) return;
    // Фиксируем без scale: иначе getBoundingClientRect ↔ transform даёт дрожь.
    dialog.style.top = "auto";
    dialog.style.transform = "none";
    var view = window.visualViewport;
    var gap = Math.max(16, Math.round(0.75 * rootPx()));
    var keyboard = 0;
    if (view && view.height) {
      keyboard = Math.max(0, Math.round((window.innerHeight || view.height) - view.height - (view.offsetTop || 0)));
    }
    dialog.style.bottom = (keyboard + gap) + "px";
  }

  function bindStubViewport() {
    if (window.__vegaStubViewportBound) return;
    window.__vegaStubViewportBound = true;
    var timer = 0;
    function sync() {
      if (!stubDialog || stubDialog.style.display === "none") return;
      window.clearTimeout(timer);
      // Один отложенный кадр после успокоения клавиатуры — без цикла на каждом scroll.
      timer = window.setTimeout(function () {
        if (!stubDialog || stubDialog.style.display === "none") return;
        placeStubInViewport(stubDialog);
      }, 120);
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", sync);
    }
  }

  function hideOverlays() {
    sheets.forEach(function (el) {
      el.style.display = "none";
      el.style.transform = "";
      el.style.transition = "";
    });
    if (valueDialog) valueDialog.style.display = "none";
    if (stubDialog) stubDialog.style.display = "none";
    var gripView = document.getElementById("vega-grip-view");
    if (gripView) gripView.style.display = "none";
    var manualView = document.getElementById("vega-manual-view");
    if (manualView) manualView.style.display = "none";
    var devices = document.getElementById("vega-devices");
    if (devices) devices.style.display = "none";
    scrim.style.display = "none";
    scrim.style.opacity = "";
    setTabBarsHidden(false);
    unlockOverlayScroll();
  }

  function fitAdvancedSettingsButton() {
    var label = document.getElementById("34_164");
    if (!label) return;
    label.textContent = "Дополнительные функции";
    label.style.width = "6.6rem";
    label.style.height = "2.4rem";
    label.style.left = "0.5rem";
    label.style.top = "0.75rem";
    label.style.lineHeight = "1rem";
    label.style.fontSize = "0.75rem";
    label.style.whiteSpace = "normal";
    var box = document.getElementById("34_230");
    if (box) {
      box.style.width = "18.75rem";
      box.style.left = "0.625rem";
      box.style.right = "auto";
      box.style.marginLeft = "0";
      box.style.marginRight = "0";
    }
  }

  function overlayMaxHeightPx() {
    var view = window.visualViewport;
    var h = view && view.height ? view.height : window.innerHeight;
    return Math.max(240, Math.round(h * 0.85));
  }

  function ensureSheetScrollSize(el) {
    var sizer = el.querySelector("[data-vega-sheet-sizer]");
    if (!sizer) {
      sizer = document.createElement("div");
      sizer.setAttribute("data-vega-sheet-sizer", "1");
      el.appendChild(sizer);
    }
    // Абсолютная вёрстка шита не даёт scrollHeight — фиксируем высоту макета.
    sizer.style.cssText = "display:block;width:1px;height:41.25rem;pointer-events:none;visibility:hidden;";
  }

  function ensureSheetGrabber(el) {
    var grab = el.querySelector("[data-vega-sheet-grab]");
    if (grab) return grab;
    grab = document.createElement("div");
    grab.setAttribute("data-vega-sheet-grab", "1");
    grab.style.cssText = "position:sticky;top:0;left:0;right:0;z-index:8;height:1.75rem;display:flex;align-items:center;justify-content:center;background:linear-gradient(#fefefe 60%, rgba(254,254,254,0));cursor:pointer;touch-action:none;";
    grab.innerHTML = '<div style="width:2.75rem;height:0.25rem;border-radius:0.125rem;background:rgba(0,0,0,.22);"></div>';
    grab.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      hideOverlays();
    });
    el.insertBefore(grab, el.firstChild);
    return grab;
  }

  function bindSheetSwipe(el) {
    if (el.getAttribute("data-vega-swipe") === "1") return;
    el.setAttribute("data-vega-swipe", "1");
    var drag = null;

    function releaseCapture(id) {
      try { el.releasePointerCapture(id); } catch (err) {}
    }

    function finishHide() {
      el.style.transform = "";
      el.style.transition = "";
      el.style.overflowY = "auto";
      hideOverlays();
    }

    function snapBack() {
      el.style.transition = "transform 0.22s ease-out";
      el.style.transform = "translateY(0)";
      scrim.style.transition = "opacity 0.22s ease-out";
      scrim.style.opacity = "1";
      window.setTimeout(function () {
        el.style.transform = "";
        el.style.transition = "";
        el.style.overflowY = "auto";
        scrim.style.transition = "";
        scrim.style.opacity = "";
      }, 220);
    }

    function dismiss(dy) {
      var h = el.getBoundingClientRect().height || overlayMaxHeightPx();
      el.style.transition = "transform 0.28s ease-out";
      el.style.transform = "translateY(" + Math.max(h, dy) + "px)";
      scrim.style.transition = "opacity 0.28s ease-out";
      scrim.style.opacity = "0";
      window.setTimeout(finishHide, 280);
    }

    el.addEventListener("pointerdown", function (event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      var onGrab = !!(event.target && event.target.closest && event.target.closest("[data-vega-sheet-grab]"));
      drag = {
        id: event.pointerId,
        y: event.clientY,
        lastY: event.clientY,
        lastT: Date.now(),
        dy: 0,
        velocity: 0,
        moving: false,
        fromGrab: onGrab,
        startScroll: el.scrollTop
      };
    });

    el.addEventListener("pointermove", function (event) {
      if (!drag || drag.id !== event.pointerId) return;
      var dy = event.clientY - drag.y;
      var now = Date.now();
      var dt = Math.max(1, now - drag.lastT);
      drag.velocity = (event.clientY - drag.lastY) / dt;
      drag.lastY = event.clientY;
      drag.lastT = now;

      // Скролл контента вверх — не перехватываем.
      if (!drag.moving && dy < -6) {
        drag = null;
        return;
      }

      // Шторка: тянем вниз с самого верха или за ручку.
      var canPull = drag.fromGrab || drag.startScroll <= 1 || el.scrollTop <= 1;
      if (!canPull) return;
      if (dy < 8 && !drag.moving) return;

      if (!drag.moving) {
        drag.moving = true;
        drag.y = event.clientY;
        dy = 0;
        el.style.overflowY = "hidden";
        try { el.setPointerCapture(event.pointerId); } catch (err) {}
      }

      if (dy < 0) dy = 0;
      // Лёгкий «резиновый» ход шторки.
      var pull = dy < 120 ? dy : 120 + (dy - 120) * 0.35;
      drag.dy = dy;
      drag.pull = pull;
      el.style.transition = "none";
      el.style.transform = "translateY(" + pull + "px)";
      scrim.style.transition = "none";
      scrim.style.opacity = String(Math.max(0.05, 1 - pull / 380));
      if (event.cancelable) event.preventDefault();
    }, { passive: false });

    function endDrag(event) {
      if (!drag || drag.id !== event.pointerId) return;
      var dy = drag.dy || 0;
      var moving = drag.moving;
      var velocity = drag.velocity || 0;
      releaseCapture(event.pointerId);
      drag = null;
      if (!moving) {
        el.style.overflowY = "auto";
        return;
      }
      var threshold = Math.min(140, overlayMaxHeightPx() * 0.18);
      if (dy > threshold || velocity > 0.7) dismiss(dy);
      else snapBack();
    }

    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
  }

  function pinOverlay(el, bottom) {
    if (el.parentElement !== document.body) document.body.appendChild(el);
    el.style.display = "block";
    el.style.position = "fixed";
    el.style.zIndex = "50";
    el.style.left = "0";
    el.style.right = "0";
    el.style.marginLeft = "auto";
    el.style.marginRight = "auto";
    el.style.bottom = bottom;
    el.style.width = "22.5rem";
    el.style.maxWidth = "100%";
    el.style.transform = "";
    el.style.transition = "";
    if (el.getAttribute("data-vega-sheet") || sheets.indexOf(el) !== -1) {
      var maxPx = overlayMaxHeightPx();
      el.style.height = maxPx + "px";
      el.style.maxHeight = maxPx + "px";
      el.style.overflowX = "hidden";
      el.style.overflowY = "auto";
      el.style.webkitOverflowScrolling = "touch";
      el.style.boxSizing = "border-box";
      el.style.paddingBottom = "max(0.75rem, env(safe-area-inset-bottom, 0px))";
      el.style.touchAction = "pan-y";
      ensureSheetScrollSize(el);
      ensureSheetGrabber(el);
      bindSheetSwipe(el);
    }
    scrim.style.display = "block";
    scrim.style.zIndex = "40";
    scrim.style.opacity = "";
    scrim.style.transition = "";
  }

  function sharpenDeviceListButton(sheet) {
    var labels = sheet.querySelectorAll("p");
    for (var i = 0; i < labels.length; i++) {
      if (normalize(labels[i].textContent) !== "Список устройств") continue;
      var style = labels[i].getAttribute("style") || "";
      if (style.indexOf("height: 3rem") === -1) continue;
      var shell = labels[i].parentElement && labels[i].parentElement.parentElement;
      if (!shell) continue;
      shell.style.cursor = "pointer";
      shell.style.zIndex = "3";
      var kids = shell.children;
      for (var j = 0; j < kids.length; j++) {
        var kidStyle = kids[j].getAttribute("style") || "";
        if (kidStyle.indexOf("border-style: solid") === -1) continue;
        kids[j].style.zIndex = "2";
        kids[j].style.border = "0.125rem solid #111";
        kids[j].style.boxSizing = "border-box";
        kids[j].style.borderRadius = "0.625rem";
        kids[j].style.pointerEvents = "none";
      }
      if (labels[i].parentElement) labels[i].parentElement.style.pointerEvents = "auto";
    }
  }

  function openSheet(title) {
    var opened = false;
    sheets.forEach(function (el) {
      if (sheetTitle(el) === title || el.getAttribute("data-vega-sheet") === title) {
        pinOverlay(el, "0");
        el.scrollTop = 0;
        if (title === "Информация об устройстве") {
          paintDisStatusButton();
          sharpenDeviceListButton(el);
        }
        opened = true;
      } else {
        el.style.display = "none";
      }
    });
    if (valueDialog) valueDialog.style.display = "none";
    if (stubDialog) stubDialog.style.display = "none";
    if (!opened) scrim.style.display = "none";
  }

  function openValueDialog() {
    if (!valueDialog) return;
    var host = document.getElementById("35_487");
    var caption = document.getElementById("35_488");
    if (host) {
      var field = host.querySelector("[data-vega-number]");
      if (!field) {
        field = document.createElement("input");
        field.setAttribute("data-vega-number", "1");
        field.type = "text";
        field.inputMode = "decimal";
        field.autocomplete = "off";
        field.placeholder = "Пример: 0.4";
        field.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;padding:0 1rem;font-size:0.875rem;font-family:Roboto-Regular,sans-serif;color:#222;outline:none;z-index:3;";
        host.appendChild(field);
        bindNumeric(field);
      }
      field.value = "";
      if (caption) caption.style.visibility = "hidden";
      window.setTimeout(function () { field.focus(); }, 0);
    }
    sheets.forEach(function (el) { el.style.display = "none"; });
    if (stubDialog) stubDialog.style.display = "none";
    pinOverlay(valueDialog, "4.5rem");
  }

  function ensureStub() {
    if (stubDialog) return stubDialog;
    var dialog = document.createElement("div");
    dialog.id = "vega-stub";
    dialog.style.cssText = "display:none;width:20.625rem;height:18.75rem;overflow:hidden;border-radius:0.875rem;background:#fefefe;box-shadow:0 0.5rem 1.5rem rgba(0,0,0,.18);";
    dialog.innerHTML = ''
      + '<p data-vega-stub-title style="position:absolute;left:1.625rem;top:1.5rem;width:17.3rem;margin:0;font-size:1.25rem;font-family:Roboto-Medium,sans-serif;font-weight:500;line-height:1.55rem;color:#111;"></p>'
      + '<p data-vega-stub-hint style="position:absolute;left:1.6875rem;top:5.35rem;width:17.25rem;margin:0;font-size:0.75rem;font-family:Roboto-Medium,sans-serif;font-weight:500;line-height:1rem;color:rgb(139,137,137);">Форма в разработке</p>'
      + '<div data-vega-stub-box style="position:absolute;left:1.625rem;top:7.15rem;width:17.375rem;height:2.625rem;border-radius:0.875rem;background:rgba(242,238,238,.6);border:0.125rem solid #dedede;box-sizing:border-box;">'
      + '<p data-vega-stub-placeholder style="position:absolute;left:1rem;top:0.85rem;margin:0;font-size:0.875rem;font-family:Roboto-Regular,sans-serif;color:rgb(139,139,139);"></p>'
      + '<input data-vega-stub-field data-vega-number="1" type="text" inputmode="decimal" autocomplete="off" style="display:none;position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;padding:0 1rem;font-size:16px;font-family:Roboto-Regular,sans-serif;color:#222;outline:none;z-index:2;"></div>'
      + '<p data-vega-stub-note style="position:absolute;left:1.625rem;top:10.35rem;width:17.25rem;margin:0;font-size:0.75rem;font-family:Roboto-Medium,sans-serif;font-weight:500;color:rgb(139,137,137);">Заглушка, как у параметра в сервисных настройках</p>'
      + '<div data-vega-grip-picks="1" style="display:none;">'
      + '<p style="position:absolute;left:1.625rem;top:6.35rem;margin:0;font-size:0.75rem;font-family:Roboto-Medium,sans-serif;font-weight:500;color:rgb(139,137,137);">Схват 1</p>'
      + '<select data-vega-grip-a style="position:absolute;left:1.625rem;top:7.2rem;width:17.375rem;height:2.625rem;border-radius:0.875rem;border:0.125rem solid #dedede;background:rgba(242,238,238,.6);padding:0 0.75rem;font-size:0.875rem;font-family:Roboto-Regular,sans-serif;color:#222;"></select>'
      + '<p style="position:absolute;left:1.625rem;top:10.05rem;margin:0;font-size:0.75rem;font-family:Roboto-Medium,sans-serif;font-weight:500;color:rgb(139,137,137);">Схват 2</p>'
      + '<select data-vega-grip-b style="position:absolute;left:1.625rem;top:10.9rem;width:17.375rem;height:2.625rem;border-radius:0.875rem;border:0.125rem solid #dedede;background:rgba(242,238,238,.6);padding:0 0.75rem;font-size:0.875rem;font-family:Roboto-Regular,sans-serif;color:#222;"></select>'
      + '</div>'
      + '<div style="position:absolute;left:1.625rem;top:14.15rem;width:7.8125rem;height:3rem;border-radius:0.625rem;background:rgb(55,90,118);cursor:pointer;"><p data-vega-stub-action style="margin:0;height:3rem;display:flex;align-items:center;justify-content:center;font-size:1rem;font-family:Roboto-Bold,sans-serif;font-weight:700;color:#fefefe;">Сохранить</p></div>'
      + '<div style="position:absolute;left:10.5625rem;top:14.15rem;width:7.8125rem;height:3rem;border-radius:0.625rem;background:#fff;border:0.125rem solid #000;box-sizing:border-box;cursor:pointer;"><p style="margin:0;height:3rem;display:flex;align-items:center;justify-content:center;font-size:1rem;font-family:Roboto-Bold,sans-serif;font-weight:700;color:#000;">Отмена</p></div>';
    document.body.appendChild(dialog);
    stubDialog = dialog;
    return dialog;
  }

  function digitsOnly(value) {
    var text = String(value || "").replace(/,/g, ".");
    var out = "";
    var dot = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch >= "0" && ch <= "9") out += ch;
      else if (ch === "." && !dot) {
        dot = true;
        out += ch;
      }
    }
    return out;
  }

  // Формат миокоэффициента: X.Y (одна цифра, точка, одна цифра), 0.0 ... 5.0
  function cleanMyoKInput(value) {
    var text = String(value || "").replace(/,/g, ".");
    var out = "";
    var dot = false;
    var before = 0;
    var after = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch >= "0" && ch <= "9") {
        if (!dot) {
          if (before >= 1) continue;
          before += 1;
          out += ch;
        } else {
          if (after >= 1) continue;
          after += 1;
          out += ch;
        }
      } else if (ch === "." && !dot && before === 1) {
        dot = true;
        out += ch;
      }
    }
    return out;
  }

  function withinSensitivity(text) {
    if (text === "" || text === ".") return true;
    if (!/^\d\.?\d?$/.test(text)) return false;
    if (text.charAt(text.length - 1) === ".") return text.charAt(0) >= "0" && text.charAt(0) <= "5";
    var value = parseFloat(text);
    return !isNaN(value) && value >= 0 && value <= 5;
  }

  function isMyoKFormat(text) {
    return /^\d\.\d$/.test(String(text || "")) && withinSensitivity(text);
  }

  function cleanUint(text) {
    var digits = String(text || "").replace(/\D/g, "");
    if (!digits) return "";
    var n = parseInt(digits, 10);
    if (isNaN(n) || n > 65535) return null;
    return String(n);
  }

  function bindNumeric(input, mode) {
    input.dataset.vegaMode = mode || "unit";
    if (!input.dataset.vegaLast) input.dataset.vegaLast = "";
    if (input.dataset.vegaBound) return;
    input.dataset.vegaBound = "1";
    function currentMode() { return input.dataset.vegaMode || "unit"; }
    input.addEventListener("beforeinput", function (event) {
      if (!event.data) return;
      if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") return;
      var integer = currentMode() === "u16";
      var i;
      for (i = 0; i < event.data.length; i++) {
        var ch = event.data.charAt(i);
        if (ch >= "0" && ch <= "9") continue;
        if (!integer && (ch === "." || ch === ",")) continue;
        event.preventDefault();
        return;
      }
      var start = input.selectionStart || 0;
      var end = input.selectionEnd || 0;
      var raw = input.value.slice(0, start) + event.data + input.value.slice(end);
      if (integer) {
        if (cleanUint(raw) === null) event.preventDefault();
        return;
      }
      if (!withinSensitivity(cleanMyoKInput(raw))) event.preventDefault();
    });
    input.addEventListener("input", function () {
      var integer = currentMode() === "u16";
      var next = integer ? cleanUint(input.value) : cleanMyoKInput(input.value);
      if (next === null || (!integer && !withinSensitivity(next))) next = input.dataset.vegaLast || "";
      if (input.value !== next) {
        var pos = input.selectionStart || next.length;
        input.value = next;
        var caret = Math.max(0, Math.min(pos, next.length));
        input.setSelectionRange(caret, caret);
      }
      input.dataset.vegaLast = input.value;
    });
  }

  function openStub(title, hint, placeholder, action, note, numeric) {
    var dialog = ensureStub();
    dialog.querySelector("[data-vega-stub-title]").textContent = title;
    dialog.querySelector("[data-vega-stub-hint]").textContent = hint || "Форма в разработке";
    dialog.querySelector("[data-vega-stub-note]").textContent = note || "Заглушка, как у параметра в сервисных настройках";
    dialog.querySelector("[data-vega-stub-action]").textContent = action || "Сохранить";
    var hintText = placeholder || "Пример: 0.4";
    var label = dialog.querySelector("[data-vega-stub-placeholder]");
    var field = dialog.querySelector("[data-vega-stub-field]");
    var mode = numeric === true ? "unit" : (typeof numeric === "string" ? numeric : "");
    dialog.dataset.vegaGrip = "";
    var picks = dialog.querySelector("[data-vega-grip-picks]");
    var box = dialog.querySelector("[data-vega-stub-box]");
    if (picks) picks.style.display = "none";
    if (box) box.style.display = "";
    dialog.querySelector("[data-vega-stub-note]").style.display = "";
    label.textContent = hintText;
    label.style.display = mode ? "none" : "";
    field.style.display = mode ? "block" : "none";
    field.value = "";
    field.placeholder = hintText;
    field.inputMode = mode === "u16" ? "numeric" : "decimal";
    field.setAttribute("enterkeyhint", "done");
    field.setAttribute("autocapitalize", "off");
    field.setAttribute("autocorrect", "off");
    field.setAttribute("spellcheck", "false");
    if (mode) bindNumeric(field, mode);
    sheets.forEach(function (el) { el.style.display = "none"; });
    if (valueDialog) valueDialog.style.display = "none";
    setTabBarsHidden(true);
    lockOverlayScroll();
    bindStubViewport();
    pinOverlay(dialog, "1rem");
    dialog.style.zIndex = "50";
    scrim.style.zIndex = "40";
    dialog.style.transform = "none";
    placeStubInViewport(dialog);
    if (mode) {
      window.setTimeout(function () { focusNoScroll(field, true); }, 30);
    }
    return dialog;
  }

  function gripPresetByName(name) {
    var key = normalize(name);
    for (var i = 0; i < GRIP_PRESETS.length; i++) {
      if (GRIP_PRESETS[i].name === key) return GRIP_PRESETS[i];
    }
    return null;
  }

  function gripAxisSame(got, expected, signed) {
    if (!got || !expected) return false;
    for (var i = 0; i < 6; i++) {
      var actual = Number(got[i]);
      var wanted = Number(expected[i]);
      if (signed) wanted = wanted === 0 ? 0 : (wanted > 0 ? 1 : -1);
      if (actual !== wanted) return false;
    }
    return true;
  }

  function matchGripPreset(speed, pos) {
    if (!speed || !pos) return null;
    for (var i = 0; i < GRIP_PRESETS.length; i++) {
      var preset = GRIP_PRESETS[i];
      var exact = gripAxisSame(speed, preset.speed, false) && gripAxisSame(pos, preset.pos, false);
      var signed = gripAxisSame(speed, preset.speed, true) && gripAxisSame(pos, preset.pos, true);
      if (exact || signed) return preset;
    }
    return null;
  }

  function gripSlotNow(speedKey, posKey) {
    var speed = bleState[speedKey];
    var pos = bleState[posKey];
    var known = !!(speed && pos);
    var preset = known ? matchGripPreset(speed, pos) : null;
    return {
      name: preset ? preset.name : UNKNOWN_GRIP,
      known: known,
      speed: known ? speed.slice(0, 6) : null,
      pos: known ? pos.slice(0, 6) : null
    };
  }

  function fillGripSelect(select, chosen, slot) {
    select.innerHTML = "";
    var names = [UNKNOWN_GRIP];
    GRIP_PRESETS.forEach(function (preset) { names.push(preset.name); });
    names.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
    select.value = names.indexOf(chosen) === -1 ? UNKNOWN_GRIP : chosen;
    select.dataset.vegaKnown = slot && slot.known ? "1" : "0";
    select.dataset.vegaVectors = JSON.stringify(slot && slot.known ? { speed: slot.speed, pos: slot.pos } : null);
  }

  function renderGripLibrary() {
    var row = document.getElementById("vega-grips");
    if (!row || row.dataset.vegaBuilt === "1") return;
    var add = document.getElementById("34_219");
    GRIP_PRESETS.forEach(function (preset) {
      var card = document.createElement("div");
      card.setAttribute("data-vega-grip-card", preset.name);
      card.setAttribute("data-vega-grip-photo", preset.photo);
      card.style.cssText = "position:relative;flex:0 0 6.125rem;isolation:isolate;width:6.125rem;height:13.375rem;cursor:pointer;";
      var face = document.createElement("div");
      face.style.cssText = "width:100%;height:100%;overflow:hidden;position:relative;border-radius:0.625rem;z-index:1;background:" + preset.bg + ";";
      var wide = preset.focus != null;
      var photoHeight = wide ? "8.1rem" : (6.125 / preset.aspect).toFixed(3) + "rem";
      var bgSize = "100% 100%";
      var bgPos = "center center";
      var mask = wide ? "14%" : "28%";
      if (wide) {
        var visible = 6.125 / (8.1 * preset.aspect);
        var align = (preset.focus - visible / 2) / (1 - visible);
        if (align < 0) align = 0;
        if (align > 1) align = 1;
        bgSize = "auto 100%";
        bgPos = (align * 100).toFixed(1) + "% center";
      }
      if (preset.frameSize) {
        photoHeight = "10.625rem";
        bgSize = preset.frameSize;
        bgPos = preset.framePos;
        mask = "";
      }
      var photo = document.createElement("div");
      photo.style.cssText = "position:absolute;left:0;right:0;bottom:0;height:" + photoHeight + ";background-color:" + preset.bg + ";background-image:url(../grip_img/" + preset.photo + ".JPG);background-size:" + bgSize + ";background-position:" + bgPos + ";background-repeat:no-repeat;" + (mask ? "-webkit-mask-image:linear-gradient(to bottom, transparent 0%, #000 " + mask + ");mask-image:linear-gradient(to bottom, transparent 0%, #000 " + mask + ");" : "");
      var title = document.createElement("p");
      title.textContent = preset.name;
      title.style.cssText = "position:absolute;left:0.5rem;right:0.4rem;top:0.4rem;height:2.05rem;margin:0;z-index:3;overflow:hidden;font-size:0.75rem;font-family:Roboto-Medium,sans-serif;font-weight:500;text-align:left;line-height:0.95rem;color:rgb(34,34,34);";
      var border = document.createElement("div");
      border.style.cssText = "position:absolute;inset:0;border-radius:0.625rem;pointer-events:none;z-index:2;border:0.125rem solid rgba(34,34,34,1);box-sizing:border-box;";
      face.appendChild(title);
      face.appendChild(photo);
      card.appendChild(face);
      card.appendChild(border);
      if (add) row.insertBefore(card, add);
      else row.appendChild(card);
    });
    row.dataset.vegaBuilt = "1";
  }

  var gripMapWidthRem = 42;
  var gripMapMoved = false;

  function gripMapMaxRem() {
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    if (rem < 1) rem = 16;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var maxCssWidth = Math.min(1600, Math.floor(4096 / dpr / 1.445));
    return Math.max(26, Math.floor(maxCssWidth / rem));
  }

  function bindGripMapPinch() {
    var scroll = document.getElementById("vega-map-scroll");
    var canvas = document.getElementById("vega-map-canvas");
    if (!scroll || !canvas || scroll.dataset.vegaPinch === "1") return;
    scroll.dataset.vegaPinch = "1";
    var startDist = 0;
    var startRem = 42;
    var lastRem = 42;
    var startX = 0;
    var startY = 0;
    function touchDist(touches) {
      var dx = touches[0].clientX - touches[1].clientX;
      var dy = touches[0].clientY - touches[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }
    scroll.addEventListener("touchstart", function (event) {
      gripMapMoved = false;
      if (event.touches.length === 1) {
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
      } else if (event.touches.length === 2) {
        gripMapMoved = true;
        startDist = touchDist(event.touches);
        startRem = gripMapWidthRem || 20;
        lastRem = startRem;
      }
    }, { passive: true });
    scroll.addEventListener("touchmove", function (event) {
      if (event.touches.length === 1) {
        if (Math.abs(event.touches[0].clientX - startX) > 10 || Math.abs(event.touches[0].clientY - startY) > 10) {
          gripMapMoved = true;
        }
      } else if (event.touches.length === 2 && startDist > 10) {
        gripMapMoved = true;
        event.preventDefault();
        var ratio = touchDist(event.touches) / startDist;
        lastRem = Math.max(20, Math.min(gripMapMaxRem(), Math.round(startRem * ratio)));
        if (lastRem <= 20) {
          canvas.classList.add("is-fit");
          canvas.style.width = "";
        } else {
          canvas.classList.remove("is-fit");
          canvas.style.width = lastRem + "rem";
        }
        syncGripMapRing();
      }
    }, { passive: false });
    scroll.addEventListener("touchend", function (event) {
      if (startDist > 0 && event.touches.length < 2) {
        startDist = 0;
        gripMapWidthRem = lastRem <= 20 ? 0 : lastRem;
      }
    }, { passive: true });
  }

  function mountGripMap() {
    var canvas = document.getElementById("vega-map-canvas");
    gripMapWidthRem = Math.min(42, gripMapMaxRem());
    if (canvas && !canvas.classList.contains("is-fit")) {
      canvas.style.width = gripMapWidthRem + "rem";
    }
    bindGripMapPinch();
    paintGripMap();
  }

  function zoomGripMap(action) {
    var canvas = document.getElementById("vega-map-canvas");
    if (!canvas) return;
    if (action === "fit") {
      gripMapWidthRem = 0;
      canvas.classList.add("is-fit");
      canvas.style.width = "";
    } else {
      var maxRem = gripMapMaxRem();
      var base = gripMapWidthRem || 20;
      gripMapWidthRem = action === "in" ? Math.min(maxRem, base + 16) : Math.max(20, base - 16);
      if (gripMapWidthRem <= 20) {
        gripMapWidthRem = 0;
        canvas.classList.add("is-fit");
        canvas.style.width = "";
      } else {
        canvas.classList.remove("is-fit");
        canvas.style.width = gripMapWidthRem + "rem";
      }
    }
    syncGripMapRing();
  }

  function ensureGripViewer() {
    var view = document.getElementById("vega-grip-view");
    if (view) return view;
    view = document.createElement("div");
    view.id = "vega-grip-view";
    view.style.cssText = "display:none;position:fixed;inset:0;width:100%;height:100%;background:#101010;z-index:80;";
    view.innerHTML = '<img data-vega-grip-view-photo alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;">'
      + '<p data-vega-grip-view-title style="position:absolute;left:1rem;right:6.5rem;top:max(0.85rem, env(safe-area-inset-top));margin:0;font-size:1rem;font-family:Roboto-Medium,sans-serif;font-weight:500;line-height:1.3rem;color:#fefefe;"></p>'
      + '<div data-vega-grip-view-close="1" style="position:absolute;top:max(0.7rem, env(safe-area-inset-top));right:0.75rem;height:2.25rem;padding:0 0.9rem;border-radius:0.625rem;background:rgb(55,90,118);cursor:pointer;display:flex;align-items:center;justify-content:center;"><p style="margin:0;font-size:0.875rem;font-family:Roboto-Bold,sans-serif;font-weight:700;color:#fefefe;pointer-events:none;">Закрыть</p></div>';
    document.body.appendChild(view);
    return view;
  }

  function ensureManualView() {
    var view = document.getElementById("vega-manual-view");
    if (view) return view;
    view = document.createElement("div");
    view.id = "vega-manual-view";
    view.style.cssText = "display:none;position:fixed;inset:0;z-index:80;background:#fefefe;flex-direction:column;";
    view.innerHTML = '<div style="flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:0.75rem;padding:max(0.7rem, env(safe-area-inset-top)) 0.75rem 0.6rem 1rem;background:#fefefe;border-bottom:0.0625rem solid #ddd;">'
      + '<p data-vega-manual-title style="margin:0;font-size:1rem;font-family:Roboto-Bold,sans-serif;font-weight:700;color:#222;">О протезе</p>'
      + '<div data-vega-manual-close="1" style="height:2.25rem;padding:0 0.9rem;border-radius:0.625rem;background:rgb(55,90,118);cursor:pointer;display:flex;align-items:center;"><p style="margin:0;font-size:0.875rem;font-family:Roboto-Bold,sans-serif;font-weight:700;color:#fefefe;pointer-events:none;">Закрыть</p></div>'
      + '</div>'
      + '<iframe data-vega-manual-frame title="О протезе" style="flex:1 1 auto;width:100%;border:0;background:#fff;"></iframe>';
    document.body.appendChild(view);
    return view;
  }

  function openManual(title, src) {
    var view = ensureManualView();
    var heading = view.querySelector("[data-vega-manual-title]");
    if (heading) heading.textContent = title;
    var frame = view.querySelector("[data-vega-manual-frame]");
    if (frame) {
      frame.title = title;
      if (frame.getAttribute("src") !== src) frame.src = src;
    }
    if (stubDialog) stubDialog.style.display = "none";
    if (valueDialog) valueDialog.style.display = "none";
    sheets.forEach(function (el) { el.style.display = "none"; });
    view.style.display = "flex";
    setTabBarsHidden(true);
    lockOverlayScroll();
  }

  function openProsthesisManual() {
    openManual("О протезе", "../vega-instruction.pdf");
  }

  function openAppGuide() {
    openManual("О приложении", "AppGuide.html");
  }

  function showGripPhotoFile(titleText, file) {
    var view = ensureGripViewer();
    view.querySelector("[data-vega-grip-view-title]").textContent = titleText;
    var img = view.querySelector("[data-vega-grip-view-photo]");
    img.alt = titleText;
    img.src = "../grip_img/" + file + ".JPG";
    if (stubDialog) stubDialog.style.display = "none";
    if (valueDialog) valueDialog.style.display = "none";
    sheets.forEach(function (el) { el.style.display = "none"; });
    scrim.style.display = "block";
    scrim.style.zIndex = "40";
    scrim.style.opacity = "";
    scrim.style.transition = "";
    view.style.display = "block";
    setTabBarsHidden(true);
    lockOverlayScroll();
  }

  function openGripPhoto(name) {
    var preset = gripPresetByName(name);
    if (!preset) return;
    showGripPhotoFile(preset.name, preset.photo);
  }

  function openMapGripPhoto(number) {
    var idx = Number(number);
    if (isNaN(idx) || idx < 0 || idx > 14) return;
    showGripPhotoFile((PHONE_GRIPS[idx] || "Схват") + ": №" + idx, "grip" + idx);
  }

  var lostVega = {
    view: null,
    canvas: null,
    ctx: null,
    raf: 0,
    state: "intro",
    score: 0,
    best: 0,
    lastTs: 0,
    shipX: 0.5,
    stars: [],
    asteroids: [],
    spawnTimer: 0,
    keyLeft: false,
    keyRight: false,
    touchDir: 0,
    steerVisual: 0,
    shipImg: null
  };

  function ensureLostVegaView() {
    if (lostVega.view) return lostVega.view;
    if (!lostVega.shipImg) {
      var shipSprite = new Image();
      shipSprite.src = "./image/vega_ship.png";
      lostVega.shipImg = shipSprite;
    }
    try {
      lostVega.best = Math.max(0, parseInt(localStorage.getItem("vega-lost-vega-best") || "0", 10) || 0);
    } catch (_e) {}
    var view = document.createElement("div");
    view.id = "vega-lost-vega";
    view.style.cssText = "display:none;position:fixed;inset:0;width:100%;height:100%;background:#060a14;z-index:85;user-select:none;-webkit-user-select:none;overflow:hidden;";
    view.innerHTML = ''
      + '<div style="position:relative;width:100%;max-width:22.5rem;height:100%;margin:0 auto;display:flex;flex-direction:column;background:#070d19;">'
      + '  <div style="display:flex;align-items:center;justify-content:space-between;gap:0.35rem;padding:max(0.6rem, env(safe-area-inset-top)) 0.65rem 0.5rem;background:#0c1629;border-bottom:0.0625rem solid rgba(110,175,255,0.28);z-index:3;">'
      + '    <div style="display:flex;flex-direction:column;gap:0.1rem;">'
      + '      <p data-lv-score style="margin:0;font-family:Roboto-Bold,sans-serif;font-size:0.82rem;font-weight:700;color:#e8f3ff;">СЧЁТ: 0</p>'
      + '      <p data-lv-best style="margin:0;font-family:Roboto-Medium,sans-serif;font-size:0.7rem;font-weight:500;color:#7fb5ea;">РЕКОРД: 0</p>'
      + '    </div>'
      + '    <div style="display:flex;align-items:center;gap:0.4rem;">'
      + '      <div data-lv-action="pause" style="display:none;height:2.1rem;padding:0 0.7rem;border-radius:0.5rem;border:0.08rem solid #5aa9ff;background:#163256;cursor:pointer;align-items:center;justify-content:center;">'
      + '        <p data-lv-pause-label style="margin:0;font-family:Roboto-Bold,sans-serif;font-size:0.78rem;font-weight:700;color:#fefefe;pointer-events:none;">Пауза</p>'
      + '      </div>'
      + '      <div data-lv-action="exit" style="height:2.1rem;padding:0 0.75rem;border-radius:0.5rem;border:0.08rem solid rgba(255,255,255,0.35);background:rgb(55,90,118);cursor:pointer;display:flex;align-items:center;justify-content:center;">'
      + '        <p style="margin:0;font-family:Roboto-Bold,sans-serif;font-size:0.78rem;font-weight:700;color:#fefefe;pointer-events:none;">Выйти из игры</p>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div style="position:relative;flex:1;width:100%;overflow:hidden;">'
      + '    <canvas data-lv-canvas style="display:block;width:100%;height:100%;"></canvas>'
      + '    <div data-lv-overlay style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1.25rem;background:rgba(5,10,20,0.78);z-index:2;text-align:center;">'
      + '      <p data-lv-title style="margin:0;font-family:Roboto-Bold,sans-serif;font-size:1.35rem;font-weight:700;letter-spacing:0.06rem;color:#66c0ff;">LOST VEGA</p>'
      + '      <p data-lv-msg style="margin:0.85rem 0 1.25rem;font-family:Roboto-Medium,sans-serif;font-size:0.95rem;font-weight:500;line-height:1.35rem;color:#f2f7ff;">Помоги маленькой Веге вернуться домой. Генерал Космодесантник рассчитывает на тебя !!!</p>'
      + '      <div data-lv-action="start" style="min-width:11.5rem;height:2.85rem;padding:0 1.25rem;border-radius:0.65rem;border:0.1rem solid #79c8ff;background:rgb(55,90,118);cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 0.25rem 0.9rem rgba(0,140,255,0.35);">'
      + '        <p data-lv-start-label style="margin:0;font-family:Roboto-Bold,sans-serif;font-size:0.98rem;font-weight:700;color:#fefefe;pointer-events:none;">Начать игру</p>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div style="display:flex;align-items:center;justify-content:space-between;gap:0.6rem;padding:0.45rem 0.75rem max(0.55rem, env(safe-area-inset-bottom));background:#0c1629;border-top:0.0625rem solid rgba(110,175,255,0.28);z-index:3;">'
      + '    <div data-lv-steer="-1" style="flex:1;background:#11203a;border:0.0625rem solid rgba(247,79,79,0.55);border-radius:0.45rem;padding:0.3rem 0.45rem;cursor:pointer;">'
      + '      <div style="display:flex;justify-content:space-between;font-family:Roboto-Bold,sans-serif;font-size:0.68rem;color:#ffb3b3;pointer-events:none;"><span>◄ MYO-1</span><span data-lv-m1-val>0.0 В</span></div>'
      + '      <div style="margin-top:0.2rem;height:0.32rem;background:rgba(255,255,255,0.12);border-radius:0.2rem;overflow:hidden;pointer-events:none;"><div data-lv-m1-bar style="width:0%;height:100%;background:rgb(247,79,79);"></div></div>'
      + '    </div>'
      + '    <div data-lv-steer="1" style="flex:1;background:#11203a;border:0.0625rem solid rgba(38,112,247,0.55);border-radius:0.45rem;padding:0.3rem 0.45rem;cursor:pointer;">'
      + '      <div style="display:flex;justify-content:space-between;font-family:Roboto-Bold,sans-serif;font-size:0.68rem;color:#b3d4ff;pointer-events:none;"><span data-lv-m2-val>0.0 В</span><span>MYO-2 ►</span></div>'
      + '      <div style="margin-top:0.2rem;height:0.32rem;background:rgba(255,255,255,0.12);border-radius:0.2rem;overflow:hidden;pointer-events:none;"><div data-lv-m2-bar style="width:0%;height:100%;background:rgb(38,112,247);"></div></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';
    document.body.appendChild(view);
    lostVega.view = view;
    lostVega.canvas = view.querySelector("[data-lv-canvas]");
    lostVega.ctx = lostVega.canvas.getContext("2d");

    function bindSteer(el, dir) {
      if (!el) return;
      el.addEventListener("pointerdown", function (e) { e.preventDefault(); lostVega.touchDir = dir; });
      el.addEventListener("pointerup", function () { if (lostVega.touchDir === dir) lostVega.touchDir = 0; });
      el.addEventListener("pointercancel", function () { if (lostVega.touchDir === dir) lostVega.touchDir = 0; });
      el.addEventListener("pointerleave", function () { if (lostVega.touchDir === dir) lostVega.touchDir = 0; });
    }
    bindSteer(view.querySelector('[data-lv-steer="-1"]'), -1);
    bindSteer(view.querySelector('[data-lv-steer="1"]'), 1);

    window.addEventListener("keydown", function (e) {
      if (!lostVega.view || lostVega.view.style.display === "none") return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A" || e.key === "ф" || e.key === "Ф") lostVega.keyLeft = true;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D" || e.key === "в" || e.key === "В") lostVega.keyRight = true;
    });
    window.addEventListener("keyup", function (e) {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A" || e.key === "ф" || e.key === "Ф") lostVega.keyLeft = false;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D" || e.key === "в" || e.key === "В") lostVega.keyRight = false;
    });

    return view;
  }

  function initLostVegaStars(w, h) {
    lostVega.stars = [];
    for (var i = 0; i < 55; i++) {
      lostVega.stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + Math.random() * 1.6,
        v: 28 + Math.random() * 85,
        a: 0.35 + Math.random() * 0.65
      });
    }
  }

  function spawnLostVegaAsteroid(w, wall) {
    var minX = wall + 22;
    var maxX = w - wall - 22;
    var r = 14 + Math.random() * 16;
    var pts = [];
    var count = 7 + Math.floor(Math.random() * 3);
    for (var i = 0; i < count; i++) {
      var ang = (i / count) * Math.PI * 2;
      var rad = r * (0.78 + Math.random() * 0.32);
      pts.push({ a: ang, r: rad });
    }
    var speedBoost = Math.min(180, lostVega.score * 0.12);
    lostVega.asteroids.push({
      x: minX + Math.random() * Math.max(10, maxX - minX),
      y: -r - 10,
      r: r,
      vy: 125 + Math.random() * 75 + speedBoost,
      vx: (Math.random() - 0.5) * 28,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.4,
      pts: pts
    });
  }

  function syncLostVegaHud() {
    var view = lostVega.view;
    if (!view) return;
    var scoreEl = view.querySelector("[data-lv-score]");
    var bestEl = view.querySelector("[data-lv-best]");
    var pauseBtn = view.querySelector('[data-lv-action="pause"]');
    var pauseLabel = view.querySelector("[data-lv-pause-label]");
    var overlay = view.querySelector("[data-lv-overlay]");
    var titleEl = view.querySelector("[data-lv-title]");
    var msgEl = view.querySelector("[data-lv-msg]");
    var startLabel = view.querySelector("[data-lv-start-label]");

    if (scoreEl) scoreEl.textContent = "СЧЁТ: " + Math.floor(lostVega.score);
    if (bestEl) bestEl.textContent = "РЕКОРД: " + Math.floor(lostVega.best);

    if (lostVega.state === "intro") {
      pauseBtn.style.display = "none";
      overlay.style.display = "flex";
      titleEl.textContent = "LOST VEGA";
      msgEl.textContent = "Помоги маленькой Веге вернуться домой. Генерал Космодесантник рассчитывает на тебя !!!";
      startLabel.textContent = "Начать игру";
    } else if (lostVega.state === "running") {
      pauseBtn.style.display = "flex";
      pauseLabel.textContent = "Пауза";
      overlay.style.display = "none";
    } else if (lostVega.state === "paused") {
      pauseBtn.style.display = "flex";
      pauseLabel.textContent = "Продолжить";
      overlay.style.display = "flex";
      titleEl.textContent = "ПАУЗА";
      msgEl.textContent = "Звездолёт удерживает курс. Нажми «Продолжить», чтобы лететь дальше.";
      startLabel.textContent = "Продолжить";
    } else if (lostVega.state === "crashed") {
      pauseBtn.style.display = "none";
      overlay.style.display = "flex";
      titleEl.textContent = "СТОЛКНОВЕНИЕ С АСТЕРОИДОМ";
      msgEl.textContent = "Счёт полёта: " + Math.floor(lostVega.score) + "  •  Рекорд: " + Math.floor(lostVega.best) + ". Помоги маленькой Веге вернуться домой!";
      startLabel.textContent = "Начать заново";
    }
  }

  function stepLostVega(ts) {
    if (!lostVega.view || lostVega.view.style.display === "none") {
      lostVega.raf = 0;
      return;
    }
    var canvas = lostVega.canvas;
    var ctx = lostVega.ctx;
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(240, Math.round(rect.width));
    var h = Math.max(300, Math.round(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      if (!lostVega.stars.length) initLostVegaStars(w, h);
    }
    if (!lostVega.lastTs) lostVega.lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - lostVega.lastTs) / 1000));
    lostVega.lastTs = ts;

    var m1 = adcToMyoVolt(bleState.myo1) || 0;
    var m2 = adcToMyoVolt(bleState.myo2) || 0;
    var m1Val = lostVega.view.querySelector("[data-lv-m1-val]");
    var m2Val = lostVega.view.querySelector("[data-lv-m2-val]");
    var m1Bar = lostVega.view.querySelector("[data-lv-m1-bar]");
    var m2Bar = lostVega.view.querySelector("[data-lv-m2-bar]");
    if (m1Val) m1Val.textContent = m1.toFixed(1) + " В";
    if (m2Val) m2Val.textContent = m2.toFixed(1) + " В";
    if (m1Bar) m1Bar.style.width = Math.min(100, Math.round((m1 / 5) * 100)) + "%";
    if (m2Bar) m2Bar.style.width = Math.min(100, Math.round((m2 / 5) * 100)) + "%";

    var wall = 14;
    var shipRadius = 22;
    var minShipX = wall + shipRadius + 4;
    var maxShipX = w - wall - shipRadius - 4;
    var shipY = h - 58;

    if (lostVega.state === "running") {
      var deadzone = 0.35;
      var leftPull = m1 > deadzone ? (m1 - deadzone) / 3.2 : 0;
      var rightPull = m2 > deadzone ? (m2 - deadzone) / 3.2 : 0;
      var steer = rightPull - leftPull;
      if (lostVega.keyLeft || lostVega.touchDir < 0) steer -= 0.85;
      if (lostVega.keyRight || lostVega.touchDir > 0) steer += 0.85;
      steer = Math.max(-1.25, Math.min(1.25, steer));
      lostVega.steerVisual = steer;

      var pxX = minShipX + lostVega.shipX * (maxShipX - minShipX);
      pxX += steer * 235 * dt;
      if (pxX < minShipX) pxX = minShipX;
      if (pxX > maxShipX) pxX = maxShipX;
      lostVega.shipX = (pxX - minShipX) / Math.max(1, maxShipX - minShipX);

      lostVega.score += dt * 25;
      if (lostVega.score > lostVega.best) {
        lostVega.best = Math.floor(lostVega.score);
        try { localStorage.setItem("vega-lost-vega-best", String(lostVega.best)); } catch (_e) {}
      }
      var scoreEl = lostVega.view.querySelector("[data-lv-score]");
      var bestEl = lostVega.view.querySelector("[data-lv-best]");
      if (scoreEl) scoreEl.textContent = "СЧЁТ: " + Math.floor(lostVega.score);
      if (bestEl) bestEl.textContent = "РЕКОРД: " + Math.floor(lostVega.best);

      lostVega.spawnTimer -= dt;
      if (lostVega.spawnTimer <= 0) {
        spawnLostVegaAsteroid(w, wall);
        var interval = Math.max(0.34, 0.88 - Math.min(0.48, lostVega.score * 0.0006));
        lostVega.spawnTimer = interval;
      }

      for (var s = 0; s < lostVega.stars.length; s++) {
        lostVega.stars[s].y += lostVega.stars[s].v * dt;
        if (lostVega.stars[s].y > h) {
          lostVega.stars[s].y = 0;
          lostVega.stars[s].x = Math.random() * w;
        }
      }

      for (var i = lostVega.asteroids.length - 1; i >= 0; i--) {
        var ast = lostVega.asteroids[i];
        ast.y += ast.vy * dt;
        ast.x += ast.vx * dt;
        ast.rot += ast.vrot * dt;
        if (ast.x - ast.r < wall) {
          ast.x = wall + ast.r;
          ast.vx = Math.abs(ast.vx);
        } else if (ast.x + ast.r > w - wall) {
          ast.x = w - wall - ast.r;
          ast.vx = -Math.abs(ast.vx);
        }
        var dx = ast.x - pxX;
        var dy = ast.y - shipY;
        var hitDist = ast.r * 0.84 + shipRadius * 0.78;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          lostVega.state = "crashed";
          syncLostVegaHud();
          break;
        }
        if (ast.y - ast.r > h + 24) {
          lostVega.asteroids.splice(i, 1);
        }
      }
    }

    ctx.fillStyle = "#060b16";
    ctx.fillRect(0, 0, w, h);

    for (var j = 0; j < lostVega.stars.length; j++) {
      var st = lostVega.stars[j];
      ctx.fillStyle = "rgba(210, 232, 255, " + st.a.toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Left and right hull walls (borders)
    ctx.fillStyle = "rgba(42, 118, 210, 0.22)";
    ctx.fillRect(0, 0, wall, h);
    ctx.fillRect(w - wall, 0, wall, h);
    ctx.strokeStyle = "#4da6ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(wall, 0);
    ctx.lineTo(wall, h);
    ctx.moveTo(w - wall, 0);
    ctx.lineTo(w - wall, h);
    ctx.stroke();

    // Asteroids
    for (var k = 0; k < lostVega.asteroids.length; k++) {
      var a = lostVega.asteroids[k];
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.beginPath();
      for (var p = 0; p < a.pts.length; p++) {
        var pt = a.pts[p];
        var ax = Math.cos(pt.a) * pt.r;
        var ay = Math.sin(pt.a) * pt.r;
        if (p === 0) ctx.moveTo(ax, ay);
        else ctx.lineTo(ax, ay);
      }
      ctx.closePath();
      ctx.fillStyle = "#596579";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#93a3bc";
      ctx.stroke();
      ctx.fillStyle = "#3f4959";
      ctx.beginPath();
      ctx.arc(a.r * 0.22, -a.r * 0.18, a.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Vega starship sprite
    var drawShipX = minShipX + lostVega.shipX * (maxShipX - minShipX);
    ctx.save();
    ctx.translate(drawShipX, shipY);
    if (lostVega.state === "running" && lostVega.steerVisual) {
      ctx.rotate(lostVega.steerVisual * 0.14);
    }

    if (lostVega.state === "running") {
      var pulse = 4 + Math.random() * 6;
      ctx.fillStyle = "rgba(56, 174, 255, 0.78)";
      ctx.beginPath();
      ctx.ellipse(-9, 20 + pulse * 0.5, 3.2, pulse, 0, 0, Math.PI * 2);
      ctx.ellipse(9, 20 + pulse * 0.5, 3.2, pulse, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (lostVega.shipImg && lostVega.shipImg.complete && lostVega.shipImg.naturalWidth > 0) {
      var sw = 56;
      var sh = 52;
      ctx.drawImage(lostVega.shipImg, -sw / 2, -sh / 2, sw, sh);
    }

    if (lostVega.state === "crashed") {
      ctx.fillStyle = "rgba(255, 110, 40, 0.72)";
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 230, 120, 0.85)";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    lostVega.raf = requestAnimationFrame(stepLostVega);
  }

  function startLostVegaRound() {
    lostVega.score = 0;
    lostVega.shipX = 0.5;
    lostVega.asteroids = [];
    lostVega.spawnTimer = 0.35;
    lostVega.state = "running";
    lostVega.lastTs = 0;
    syncLostVegaHud();
  }

  function toggleLostVegaPause() {
    if (lostVega.state === "running") {
      lostVega.state = "paused";
      syncLostVegaHud();
    } else if (lostVega.state === "paused") {
      lostVega.state = "running";
      lostVega.lastTs = 0;
      syncLostVegaHud();
    }
  }

  function openLostVega() {
    var view = ensureLostVegaView();
    lostVega.state = "intro";
    lostVega.score = 0;
    lostVega.shipX = 0.5;
    lostVega.asteroids = [];
    lostVega.lastTs = 0;
    view.style.display = "block";
    setTabBarsHidden(true);
    lockOverlayScroll();
    syncLostVegaHud();
    if (!lostVega.raf) lostVega.raf = requestAnimationFrame(stepLostVega);
  }

  function closeLostVega() {
    if (!lostVega.view) return;
    lostVega.view.style.display = "none";
    lostVega.state = "intro";
    lostVega.keyLeft = false;
    lostVega.keyRight = false;
    lostVega.touchDir = 0;
    if (lostVega.raf) {
      cancelAnimationFrame(lostVega.raf);
      lostVega.raf = 0;
    }
    setTabBarsHidden(false);
    unlockOverlayScroll();
  }

  function openGripLoad() {
    pendingMode = "";
    editingSensor = "";
    var dialog = openStub("Загрузить схваты", "Выберите два схвата из библиотеки", "", "Отправить", " ", "");
    dialog.dataset.vegaGrip = "1";
    dialog.querySelector("[data-vega-stub-box]").style.display = "none";
    dialog.querySelector("[data-vega-stub-note]").style.display = "none";
    var picks = dialog.querySelector("[data-vega-grip-picks]");
    picks.style.display = "block";
    var slotA = gripSlotNow("custom1Speed", "custom1Pos");
    var slotB = gripSlotNow("custom2Speed", "custom2Pos");
    fillGripSelect(picks.querySelector("[data-vega-grip-a]"), slotA.name, slotA);
    fillGripSelect(picks.querySelector("[data-vega-grip-b]"), slotB.name, slotB);
  }

  function gripChoiceVectors(select) {
    var preset = gripPresetByName(select.value);
    if (preset) return { speed: preset.speed.slice(), pos: preset.pos.slice() };
    if (select.dataset.vegaKnown !== "1") return null;
    try { return JSON.parse(select.dataset.vegaVectors || "null"); }
    catch (e) { return null; }
  }

  function saveGripLoad() {
    var dialog = document.getElementById("vega-stub");
    if (!dialog || dialog.dataset.vegaGrip !== "1") return true;
    var a = dialog.querySelector("[data-vega-grip-a]");
    var b = dialog.querySelector("[data-vega-grip-b]");
    var gripA = gripChoiceVectors(a);
    var gripB = gripChoiceVectors(b);
    if (!gripA || !gripB) {
      toast("На протезе нет считанной конфигурации для неизвестного схвата");
      return false;
    }
    if (!prosthesisConnected()) {
      toast("Протез не подключён");
      return false;
    }
    dialog.dataset.vegaGrip = "";
    bleRequest({
      cmd: "load_grips",
      custom1Speed: gripA.speed,
      custom1Pos: gripA.pos,
      custom2Speed: gripB.speed,
      custom2Pos: gripB.pos
    });
    return true;
  }

  function rootPx() {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  function inRem(rect) {
    var px = rootPx();
    return { w: rect.width / px, h: rect.height / px };
  }

  function routeOf(node) {
    if (!node || node.nodeType !== 1) return "";
    var file = ROUTES[normalize(node.innerText)];
    if (!file) return "";
    var box = inRem(node.getBoundingClientRect());
    if (box.w < 0.5 || box.h < 0.5 || box.h > 12 || box.w > 22.5) return "";
    return file;
  }

  function findRoute(target) {
    var node = target;
    while (node && node !== document.body) {
      var file = routeOf(node);
      if (file) return file;
      node = node.parentElement;
    }
    return "";
  }

  function isUpButton(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute("data-vega-up") === "1") return true;
      var style = node.getAttribute("style") || "";
      if (style.indexOf("width: 3.875rem") !== -1 && style.indexOf("height: 3.875rem") !== -1) return true;
      node = node.parentElement;
    }
    return false;
  }

  function headerShell(node) {
    var shell = node;
    while (shell && shell !== document.body) {
      var shellStyle = shell.getAttribute("style") || "";
      if (shellStyle.indexOf("width: 3.125rem") !== -1 && shellStyle.indexOf("height: 3.1875rem") !== -1) return shell;
      shell = shell.parentElement;
    }
    return null;
  }

  function hideIconBesideNotification() {
    var nodes = document.querySelectorAll("div");
    var bell = null;
    var bleShells = [];
    for (var i = 0; i < nodes.length; i++) {
      var style = nodes[i].getAttribute("style") || "";
      var isBell = style.indexOf("953999f3aefcce454ce665b5493f1ae4d5842efd") !== -1 || style.indexOf("d4fcacf4ac2660b0476c8408d717a0b3db741651") !== -1;
      var isBle = style.indexOf("048714f41f6a2ee43d002635a94f596ed8f94b7c") !== -1;
      if (!isBell && !isBle) continue;
      var shell = headerShell(nodes[i]);
      if (!shell) continue;
      if (isBell) {
        if (style.indexOf("953999f3aefcce454ce665b5493f1ae4d5842efd") !== -1) bell = shell;
        shell.style.display = "none";
      } else bleShells.push(shell);
    }
    var bellStyle = bell ? (bell.getAttribute("style") || "") : "";
    var useRight = bellStyle.indexOf("right:") !== -1 && bellStyle.indexOf("left:") === -1;
    bleShells.forEach(function (shell) {
      if (useRight) {
        shell.style.right = "1.25rem";
        shell.style.left = "auto";
      } else {
        shell.style.left = "18.125rem";
        shell.style.right = "auto";
      }
    });
  }

  function pinUpButton(button) {
    button.setAttribute("data-vega-up", "1");
    button.style.position = "fixed";
    button.style.zIndex = "3";
    button.style.top = "auto";
    button.style.left = "auto";
    button.style.margin = "0";
    button.style.bottom = "5.15rem";
    button.style.right = "max(0.875rem, calc((100vw - 22.5rem) / 2 + 0.875rem))";
    button.style.cursor = "pointer";
  }

  function ensureUpButton() {
    var nodes = document.querySelectorAll("div");
    var found = null;
    for (var i = 0; i < nodes.length; i++) {
      var style = nodes[i].getAttribute("style") || "";
      if (style.indexOf("width: 3.875rem") === -1 || style.indexOf("height: 3.875rem") === -1) continue;
      if (!found) found = nodes[i];
      else nodes[i].style.display = "none";
    }
    if (!found) {
      found = document.createElement("div");
      found.style.width = "3.875rem";
      found.style.height = "3.875rem";
      found.style.backgroundImage = "url(./image/Frame_34_225.svg)";
      found.style.backgroundSize = "100% 100%";
      found.style.backgroundRepeat = "no-repeat";
      document.body.appendChild(found);
    }
    pinUpButton(found);
    syncUpButton();
    if (!document.body.dataset.vegaUpSync) {
      document.body.dataset.vegaUpSync = "1";
      document.addEventListener("scroll", syncUpButton, true);
      window.addEventListener("resize", syncUpButton);
      window.setInterval(syncUpButton, 250);
    }
  }

  function syncUpButton() {
    var button = document.querySelector("[data-vega-up]");
    if (!button) return;
    var br = button.getBoundingClientRect();
    var cover = false;
    ["34_834", "34_868"].forEach(function (id) {
      var icon = document.getElementById(id);
      if (!icon) return;
      var r = icon.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      if (br.left < r.right && br.right > r.left && br.top < r.bottom && br.bottom > r.top) cover = true;
    });
    var badges = document.querySelectorAll("[data-vega-param-value]");
    for (var i = 0; i < badges.length; i++) {
      var box = badges[i].getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      if (br.left < box.right && br.right > box.left && br.top < box.bottom && br.bottom > box.top) cover = true;
    }
    button.style.visibility = cover ? "hidden" : "";
  }

  function isDeviceCard(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.id === "34_168") return true;
      node = node.parentElement;
    }
    return false;
  }

  function inServiceParams(target) {
    var node = target;
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("height: 45rem") !== -1) return true;
      node = node.parentElement;
    }
    return false;
  }

  var SERVICE_PARAMS = [
    { id: "35_402", key: "dir_treshold", def: 105, name: "Порог отсечки миосигнала" },
    { id: "35_403", key: "TrigPercentTreshold", def: 2, name: "Порог триггера по абсолютной разнице" },
    { id: "35_404", key: "TriggerBlocks", def: 50, name: "Значение триггера, блок. движение" },
    { id: "35_429", key: "TrigTresholdHigh", def: 945, name: "Верхний порог триггера" },
    { id: "35_413", key: "TrigTresholdLow", def: 819, name: "Нижний порог триггера" },
    { id: "35_416", key: "DifTriggerPlus", def: 50, name: "Скорость роста триггера" },
    { id: "35_418", key: "DifTriggerMinus", def: 6, name: "Скорость падения триггера" },
    { id: "35_449", key: "TrigDelayMax", def: 945, name: "Максимальная задержка триигера" },
    { id: "35_450", key: "DifTrDelayMinus", def: 1, name: "Скорость уменьшения задержки" },
    { id: "35_442", key: "DifMovePlus", def: 3, name: "Скорость увеличения движения" },
    { id: "35_444", key: "DifMoveMinus", def: 2, name: "Скорость уменьшения движения:" },
    { id: "35_446", key: "MoveTresholdHigh", def: 315, name: "Макс. значение переменной движения" },
    { id: "35_452", key: "MoveBlocks", def: 20, name: "Значение move, блокирующее триггеры" },
    { id: "35_454", key: "dead_Zone_Myo1", def: 250, name: "Зона нечувствительности MYO-1" },
    { id: "35_456", key: "dead_Zone_Myo2", def: 250, name: "Зона нечувствительности MYO-2" }
  ];
  var SERVICE_BY_ID = {};
  SERVICE_PARAMS.forEach(function (spec) { SERVICE_BY_ID[spec.id] = spec; });
  var editingParam = null;
  var PARAM_STORE = "vega-myo-advanced";

  function loadParams() {
    var saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(PARAM_STORE) || "{}"); } catch (e) { saved = {}; }
    var values = {};
    SERVICE_PARAMS.forEach(function (spec) {
      var n = parseInt(saved[spec.key], 10);
      values[spec.key] = isNaN(n) || n < 0 || n > 65535 ? spec.def : n;
    });
    return values;
  }

  function storeParams(values) {
    sessionStorage.setItem(PARAM_STORE, JSON.stringify(values));
    paintParamValues();
  }

  function paintParamValues() {
    var values = loadParams();
    SERVICE_PARAMS.forEach(function (spec) {
      var row = document.getElementById(spec.id);
      if (!row) return;
      var name = row.querySelector("[data-vega-param-name]");
      var badge = row.querySelector("[data-vega-param-value]");
      if (!name) {
        row.textContent = "";
        row.style.display = "flex";
        row.style.flexDirection = "row";
        row.style.alignItems = "center";
        row.style.justifyContent = "space-between";
        row.style.width = "18.75rem";
        row.style.cursor = "pointer";
        name = document.createElement("span");
        name.setAttribute("data-vega-param-name", "1");
        name.textContent = spec.name;
        name.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1 1 auto;";
        badge = document.createElement("span");
        badge.setAttribute("data-vega-param-value", "1");
        badge.style.cssText = "flex:0 0 auto;margin-left:0.75rem;font-family:Roboto-Bold,sans-serif;font-weight:700;color:rgb(55,90,118);";
        row.appendChild(name);
        row.appendChild(badge);
      }
      badge.textContent = String(values[spec.key]);
    });
  }

  function serviceParamRow(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.id && SERVICE_BY_ID[node.id]) return node;
      node = node.parentElement;
    }
    return null;
  }

  function prosthesisServiceMode() {
    return !!bleState.connected && bleState.mode === "service";
  }

  function openParam(row) {
    if (!prosthesisServiceMode()) return;
    var spec = SERVICE_BY_ID[row.id];
    if (!spec) return;
    var current = String(loadParams()[spec.key]);
    openStub(spec.name, "Введите целое значение", "Например: " + spec.def, "Сохранить", "Диапазон значений: 0 ... 65535", "u16");
    editingParam = spec.key;
    pendingMode = "";
    editingSensor = "";
    var field = document.querySelector("#vega-stub [data-vega-stub-field]");
    field.value = current;
    field.dataset.vegaLast = current;
  }

  function saveParam() {
    var field = document.querySelector("#vega-stub [data-vega-stub-field]");
    var cleaned = field ? cleanUint(field.value) : null;
    if (!editingParam || cleaned === null || cleaned === "") return;
    var values = loadParams();
    values[editingParam] = parseInt(cleaned, 10);
    editingParam = null;
    storeParams(values);
    hideOverlays();
    bleRequest({ cmd: "write_myo", values: values });
  }

  function resetParams() {
    var values = {};
    SERVICE_PARAMS.forEach(function (spec) { values[spec.key] = spec.def; });
    editingParam = null;
    storeParams(values);
    hideOverlays();
    bleRequest({ cmd: "write_myo", values: values });
  }

  var SERVICE_PASSWORD = "193409";
  var devOpen = true;
  var serviceScrolled = false;
  var FINGERS = ["Большой палец", "Указательный палец", "Средний палец", "Безымянный палец", "Мизинец"];

  function serviceUnlocked() {
    return sessionStorage.getItem("vega-service") === "1";
  }

  function initPassword() {
    var hint = document.getElementById("35_790");
    var box = document.getElementById("35_789");
    if (!hint || !box || box.querySelector("input")) return;
    hint.style.display = "none";
    var input = document.createElement("input");
    input.setAttribute("data-vega-password", "1");
    input.type = "password";
    input.inputMode = "numeric";
    input.placeholder = "Пароль";
    input.autocomplete = "off";
    input.maxLength = 12;
    input.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;padding:0 1.25rem;font-size:0.875rem;font-family:Roboto-Regular,sans-serif;color:#222;z-index:2;outline:none;";
    box.appendChild(input);
    input.addEventListener("input", function () {
      var err = box.querySelector("[data-vega-pass-error]");
      if (err) err.remove();
      box.style.boxShadow = "";
    });
    input.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") return;
      event.preventDefault();
      submitPassword();
    });
  }

  function submitPassword() {
    var input = document.querySelector("[data-vega-password]");
    var box = document.getElementById("35_789");
    if (!input || !box) return;
    if (input.value.trim() === SERVICE_PASSWORD) {
      sessionStorage.setItem("vega-service", "1");
      go("Setting.html#service");
      return;
    }
    var err = box.querySelector("[data-vega-pass-error]");
    if (!err) {
      err = document.createElement("p");
      err.setAttribute("data-vega-pass-error", "1");
      err.textContent = "Неверный пароль";
      err.style.cssText = "position:absolute;left:0.25rem;top:2.9rem;margin:0;font-size:0.75rem;font-family:Roboto-Medium,sans-serif;font-weight:500;color:#b42318;z-index:3;width:12rem;";
      box.appendChild(err);
    }
    box.style.boxShadow = "0 0 0 0.125rem #b42318";
    input.focus();
  }

  function wrapDevChevron() {
    var right = document.getElementById("35_461");
    var left = document.getElementById("35_462");
    if (!right || !left || document.getElementById("vega-dev-chevron")) return;
    var wrap = document.createElement("div");
    wrap.id = "vega-dev-chevron";
    wrap.style.cssText = "position:absolute;left:18.8975rem;top:1.0216rem;width:1.0662rem;height:0.6676rem;transform-origin:center center;";
    right.parentElement.appendChild(wrap);
    wrap.appendChild(left);
    wrap.appendChild(right);
    left.style.left = "0";
    left.style.top = "0.0354rem";
    right.style.left = "0.5018rem";
    right.style.top = "0";
  }

  function ensureExitButton() {
    var reset = document.getElementById("35_473");
    if (!reset || document.getElementById("vega-service-exit")) return;
    var button = document.createElement("div");
    button.id = "vega-service-exit";
    button.style.cssText = "position:absolute;left:-5.6875rem;right:5.6875rem;width:9.375rem;height:3.3125rem;margin-left:auto;margin-right:auto;cursor:pointer;";
    var face = document.createElement("div");
    face.style.cssText = "position:absolute;inset:0;border-radius:0.875rem;background:#fff;border:0.125rem solid #000;box-sizing:border-box;";
    var label = document.createElement("p");
    label.textContent = "Выйти из сервисного режима";
    label.style.cssText = "position:absolute;left:0.4rem;right:0.4rem;top:0.35rem;bottom:0.35rem;margin:0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:0.875rem;font-family:Roboto-Medium,sans-serif;font-weight:500;letter-spacing:0.0156rem;line-height:1.05rem;color:rgba(0,0,0,.8);";
    button.appendChild(face);
    button.appendChild(label);
    reset.parentElement.appendChild(button);
  }

  function paintModeToggle() {
    var label = document.getElementById("vega-mode-toggle-label");
    if (!label) return;
    label.textContent = bleState.mode === "service"
      ? "Переключить в пользовательский режим"
      : "Переключить в сервисный режим";
  }

  function blockButton(id, text) {
    var button = document.getElementById(id);
    if (button) return button;
    button = document.createElement("div");
    button.id = id;
    button.style.cssText = "position:absolute;left:1rem;width:18.75rem;height:3.5rem;cursor:pointer;";
    var face = document.createElement("div");
    face.style.cssText = "position:absolute;inset:0;border-radius:0.875rem;background:#fff;border:0.125rem solid #000;box-sizing:border-box;";
    var label = document.createElement("p");
    label.id = id + "-label";
    label.textContent = text;
    label.style.cssText = "position:absolute;left:0.55rem;right:0.55rem;top:0.3rem;bottom:0.3rem;margin:0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:0.875rem;font-family:Roboto-Medium,sans-serif;font-weight:500;line-height:1.1rem;color:rgba(0,0,0,.8);";
    button.appendChild(face);
    button.appendChild(label);
    return button;
  }

  function ensureDevTools() {
    var dev = document.getElementById("35_468");
    var block = document.getElementById("35_410");
    var reset = document.getElementById("35_473");
    if (!dev || !block || !reset) return;
    if (block.parentElement !== dev) dev.appendChild(block);
    if (reset.parentElement !== dev) dev.appendChild(reset);
    ["35_469", "35_470", "35_471"].forEach(function (id) {
      var row = document.getElementById(id);
      if (row) row.style.display = "none";
    });
    var stale = document.getElementById("vega-mode-service");
    if (stale) stale.style.display = "none";
    var mode = blockButton("vega-mode-toggle", "Переключить в сервисный режим");
    var refresh = blockButton("vega-refresh-myo", "Обновить настройки протеза");
    if (mode.parentElement !== dev) dev.appendChild(mode);
    if (refresh.parentElement !== dev) dev.appendChild(refresh);
    var face = document.getElementById("12_10");
    if (face) {
      face.style.width = "18.75rem";
      face.style.height = "3.5rem";
    }
    var resetLabel = document.getElementById("12_11");
    if (resetLabel) {
      resetLabel.style.width = "17.5rem";
      resetLabel.style.height = "2.5rem";
      resetLabel.style.left = "0.625rem";
      resetLabel.style.top = "0.5rem";
      resetLabel.style.lineHeight = "1.15rem";
    }
    reset.style.width = "18.75rem";
    reset.style.height = "3.5rem";
    reset.style.left = "1rem";
    reset.style.right = "auto";
    reset.style.marginLeft = "0";
    reset.style.marginRight = "0";
    reset.style.cursor = "pointer";
    paintModeToggle();
  }

  function exitServiceMode() {
    sessionStorage.removeItem("vega-service");
    if (window.location.hash === "#service") {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    layoutService();
    [document.scrollingElement, document.documentElement, document.body].forEach(function (el) {
      if (el && typeof el.scrollTo === "function") el.scrollTo({ top: 0, behavior: "smooth" });
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function layoutService() {
    var art = document.getElementById("35_244");
    var title = document.getElementById("35_408");
    var block = document.getElementById("35_410");
    var dev = document.getElementById("35_468");
    var bg = document.getElementById("35_458");
    var reset = document.getElementById("35_473");
    var header = document.getElementById("35_459");
    var exitBtn = document.getElementById("vega-service-exit");
    if (!art || !title || !block || !dev || !reset) return;
    var authed = serviceUnlocked();
    title.style.display = authed ? "" : "none";
    block.style.display = authed ? "" : "none";
    dev.style.display = authed ? "" : "none";
    reset.style.display = authed ? "" : "none";
    if (exitBtn) exitBtn.style.display = authed ? "" : "none";
    if (!authed) {
      art.style.height = "28rem";
      block.style.display = "none";
      return;
    }
    ensureDevTools();
    var showParams = devOpen && prosthesisServiceMode();
    var headerH = 2.625;
    var paramsTop = 3;
    var paramsH = showParams ? 45 : 0;
    var btnH = 3.5;
    var gap = 0.75;
    var refresh = document.getElementById("vega-refresh-myo");
    var modeBtn = document.getElementById("vega-mode-toggle");
    var buttonsTop = showParams ? paramsTop + paramsH + 0.6 : headerH + 0.75;
    var buttons = showParams ? [modeBtn, refresh, reset] : [modeBtn];
    var openH = buttonsTop + btnH * buttons.length + gap * Math.max(0, buttons.length - 1) + 0.6;
    var panelTop = 29.75;
    var panelH = devOpen ? openH : headerH;
    dev.style.top = panelTop + "rem";
    dev.style.height = panelH + "rem";
    dev.style.overflow = "hidden";
    if (bg) bg.style.height = panelH + "rem";
    block.style.display = showParams ? "block" : "none";
    block.style.top = paramsTop + "rem";
    block.style.left = "0.47rem";
    block.style.right = "auto";
    block.style.marginLeft = "0";
    block.style.marginRight = "0";
    block.style.width = "20rem";
    reset.style.display = "none";
    if (refresh) refresh.style.display = "none";
    buttons.forEach(function (el, index) {
      if (!el) return;
      el.style.display = devOpen ? "block" : "none";
      el.style.position = "absolute";
      el.style.left = "1rem";
      el.style.top = (buttonsTop + index * (btnH + gap)) + "rem";
    });
    if (exitBtn) exitBtn.style.top = (panelTop + panelH + 1) + "rem";
    art.style.height = (panelTop + panelH + 8) + "rem";
    if (header) header.style.cursor = "pointer";
    var chevron = document.getElementById("vega-dev-chevron");
    if (chevron) chevron.style.transform = devOpen ? "" : "rotate(180deg)";
    if (!serviceScrolled && window.location.hash === "#service") {
      serviceScrolled = true;
      window.setTimeout(function () {
        title.scrollIntoView({ block: "start" });
      }, 50);
    }
  }

  function devHeaderHit(target) {
    var header = document.getElementById("35_459");
    return !!(header && header.contains(target));
  }

  function editorBar(target) {
    var node = target;
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("width: 18.25rem") !== -1 && style.indexOf("height: 2.625rem") !== -1 && style.indexOf("rgba(195, 222, 244") !== -1) {
        var parent = node.parentElement;
        var parentStyle = parent ? (parent.getAttribute("style") || "") : "";
        if (parentStyle.indexOf("width: 18.25rem") !== -1 && parentStyle.indexOf("height: 2.625rem") !== -1) return parent;
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function closeMenus() {
    var menus = document.querySelectorAll("[data-vega-menu]");
    for (var i = 0; i < menus.length; i++) {
      var bar = menus[i].parentElement;
      var card = bar && bar.parentElement;
      if (card) card.style.zIndex = "";
      var chev = bar && bar.querySelector("[data-vega-chevron]");
      if (chev) chev.style.transform = "";
      menus[i].remove();
    }
  }

  function openFingerMenu(bar) {
    var label = bar.querySelector("p");
    var current = label ? normalize(label.textContent) : "";
    var menu = document.createElement("div");
    menu.setAttribute("data-vega-menu", "1");
    menu.style.cssText = "position:absolute;left:0;right:0;top:calc(100% + 0.25rem);z-index:9;background:#fff;border-radius:0.625rem;box-shadow:0 0.35rem 1rem rgba(0,0,0,.18);overflow:hidden;";
    FINGERS.forEach(function (name) {
      var item = document.createElement("button");
      item.type = "button";
      item.textContent = name;
      item.style.cssText = "display:block;width:100%;text-align:left;border:0;border-bottom:0.0625rem solid #eee;background:" + (name === current ? "rgba(195,222,244,.55)" : "#fff") + ";padding:0.7rem 0.875rem;font-size:0.875rem;font-family:Roboto-Medium,sans-serif;font-weight:500;color:#222;cursor:pointer;";
      item.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (label) label.textContent = name;
        closeMenus();
      });
      menu.appendChild(item);
    });
    bar.appendChild(menu);
    if (bar.parentElement) bar.parentElement.style.zIndex = "8";
    var chev = bar.querySelector("div[style*='height: 0.6661rem']");
    if (chev) {
      chev.setAttribute("data-vega-chevron", "1");
      chev.style.transformOrigin = "center";
      chev.style.transform = "rotate(180deg)";
    }
  }

  function sideLabels(track) {
    var card = track.parentElement;
    if (!card) return [];
    var trackRect = track.getBoundingClientRect();
    var mid = trackRect.top + trackRect.height / 2;
    var limit = 1.8 * rootPx();
    var found = [];
    var nodes = card.querySelectorAll("p");
    for (var i = 0; i < nodes.length; i++) {
      var text = normalize(nodes[i].textContent);
      if (!text || text.length > 18) continue;
      var rect = nodes[i].getBoundingClientRect();
      if (Math.abs(rect.top + rect.height / 2 - mid) > limit) continue;
      found.push(nodes[i]);
    }
    found.sort(function (a, b) {
      return a.getBoundingClientRect().left - b.getBoundingClientRect().left;
    });
    return found.slice(0, 2);
  }

  function bindSwitches() {
    var nodes = document.querySelectorAll("div");
    for (var i = 0; i < nodes.length; i++) {
      var style = nodes[i].getAttribute("style") || "";
      if (style.indexOf("width: 3.3125rem") === -1 || style.indexOf("height: 1.75rem") === -1) continue;
      var track = nodes[i];
      var thumb = track.nextElementSibling;
      if (!thumb) continue;
      var thumbStyle = thumb.getAttribute("style") || "";
      if (thumbStyle.indexOf("width: 1.25rem") === -1 || thumbStyle.indexOf("height: 1.25rem") === -1) continue;
      bindSwitch(track, thumb);
    }
  }

  function bindSwitch(track, thumb) {
    var labels = sideLabels(track);
    var drag = { moved: false, x: 0 };
    track.style.cursor = "pointer";
    track.style.touchAction = "none";
    thumb.style.cursor = "pointer";
    thumb.style.touchAction = "none";
    thumb.style.zIndex = "2";

    function paint(toRight) {
      var active = "rgba(34, 34, 34, 1)";
      var idle = "rgba(179, 172, 172, 1)";
      if (labels[0]) labels[0].style.color = toRight ? idle : active;
      if (labels[1]) labels[1].style.color = toRight ? active : idle;
    }

    function setSide(toRight) {
      var parent = thumb.parentElement;
      var parentRect = parent.getBoundingClientRect();
      var trackRect = track.getBoundingClientRect();
      var thumbRect = thumb.getBoundingClientRect();
      var px = rootPx();
      var pad = 0.12 * px;
      var x = toRight ? trackRect.right - parentRect.left - thumbRect.width - pad : trackRect.left - parentRect.left + pad;
      var y = thumbRect.top - parentRect.top;
      thumb.dataset.vegaSide = toRight ? "right" : "left";
      thumb.style.left = (x / px) + "rem";
      thumb.style.right = "auto";
      thumb.style.top = (y / px) + "rem";
      thumb.style.bottom = "auto";
      thumb.style.margin = "0";
      paint(toRight);
    }

    setSide(false);
    labels.forEach(function (label, index) {
      label.style.cursor = "pointer";
      label.addEventListener("click", function (event) {
        event.stopPropagation();
        setSide(index === 1);
      });
    });
    thumb.addEventListener("pointerdown", function (event) {
      drag.moved = false;
      drag.x = event.clientX;
      thumb.setPointerCapture(event.pointerId);
    });
    thumb.addEventListener("pointermove", function (event) {
      if (!thumb.hasPointerCapture(event.pointerId)) return;
      if (Math.abs(event.clientX - drag.x) > 4) drag.moved = true;
      var rect = track.getBoundingClientRect();
      setSide(event.clientX >= rect.left + rect.width / 2);
    });
    function toggle(event) {
      event.stopPropagation();
      if (drag.moved) {
        drag.moved = false;
        return;
      }
      setSide(thumb.dataset.vegaSide !== "right");
    }
    thumb.addEventListener("click", toggle);
    track.addEventListener("click", function (event) {
      if (event.target === thumb) return;
      toggle(event);
    });
  }

  function isCheckShell(el) {
    if (!el || el.nodeType !== 1) return false;
    var style = el.getAttribute("style") || "";
    if (style.indexOf("width: 1.375rem") === -1 || style.indexOf("height: 1.375rem") === -1) return false;
    if ((style + el.innerHTML).indexOf("border-radius: 0.5rem") === -1) return false;
    return true;
  }

  function checkMark(shell) {
    var ready = shell.querySelector("[data-vega-check]");
    if (ready) return ready;
    var scope = shell.parentElement || shell;
    var nodes = scope.querySelectorAll("div");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] === shell) continue;
      var style = nodes[i].getAttribute("style") || "";
      var roleMark = style.indexOf("Rectangle19") !== -1;
      var box = nodes[i].getBoundingClientRect();
      var host = shell.getBoundingClientRect();
      var near = shell.contains(nodes[i]) || Math.abs(box.left - host.left) < 12;
      if (!near && !roleMark) continue;
      if (roleMark || (style.indexOf("width: 1rem") !== -1 && style.indexOf("55.451183") !== -1)) {
        nodes[i].setAttribute("data-vega-check", "1");
        return nodes[i];
      }
    }
    var mark = document.createElement("div");
    mark.setAttribute("data-vega-check", "1");
    mark.style.cssText = "display:none;position:absolute;left:0.1875rem;top:0.1875rem;width:1rem;height:1rem;border-radius:0.375rem;background:rgb(55,90,118);border:0.125rem solid rgb(214,229,246);box-sizing:border-box;z-index:2;";
    shell.appendChild(mark);
    return mark;
  }

  function setChecked(shell, on) {
    var mark = checkMark(shell);
    mark.style.display = on ? "block" : "none";
    shell.dataset.vegaChecked = on ? "1" : "0";
    if (on) {
      mark.classList.remove("vega-mark-in");
      void mark.offsetWidth;
      mark.classList.add("vega-mark-in");
    }
  }

  function bindOneCheck(shell) {
    var mark = checkMark(shell);
    var shown = !!mark.getAttribute("style") && mark.style.display !== "none" && getComputedStyle(mark).display !== "none";
    shell.dataset.vegaChecked = shown ? "1" : "0";
    if (!shown) mark.style.display = "none";
    var row = shell.parentElement;
    var host = row && inRem(row.getBoundingClientRect()).h < 4 ? row : shell;
    host.style.cursor = "pointer";
    host.addEventListener("click", function (event) {
      event.stopPropagation();
      setChecked(shell, shell.dataset.vegaChecked !== "1");
    });
  }

  function paintMyoRoles() {
    var inverted = Number(bleState.myoMode) === 1;
    var openHand = "Раскрытие руки";
    var closeHand = "Сжатие руки";
    ["34_843", "34_869"].forEach(function (id, index) {
      var node = document.getElementById(id);
      if (!node) return;
      var mine = index === 0 ? inverted : !inverted;
      node.textContent = mine ? openHand : closeHand;
      node.style.width = "8.75rem";
      node.style.whiteSpace = "nowrap";
    });
    var shell = document.getElementById("34_846");
    if (shell) setChecked(shell, inverted);
  }

  function bindMyoInvert() {
    var shell = document.getElementById("34_846");
    if (!shell || shell.dataset.vegaMyoBound === "1") return;
    shell.dataset.vegaMyoBound = "1";
    var host = shell.parentElement || shell;
    host.style.cursor = "pointer";
    host.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (!bleState.connected) {
        toast("Протез не подключён");
        return;
      }
      bleRequest({ cmd: "myo_role" });
    });
  }

  function bindChecks() {
    var nodes = document.querySelectorAll("div");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].id === "34_846") continue;
      if (!isCheckShell(nodes[i]) || isCheckShell(nodes[i].parentElement)) continue;
      bindOneCheck(nodes[i]);
    }
    bindMyoInvert();
    paintMyoRoles();
  }

  function paintChip(chip, on) {
    var label = chip.querySelector("p");
    if (!chip.dataset.vegaBg) {
      chip.dataset.vegaBg = getComputedStyle(chip).backgroundColor;
      if (label) chip.dataset.vegaColor = getComputedStyle(label).color;
    }
    chip.dataset.vegaOff = on ? "0" : "1";
    if (on) {
      var idle = (chip.dataset.vegaBg || "").indexOf("254") !== -1;
      chip.style.backgroundColor = idle ? "rgb(55,90,118)" : chip.dataset.vegaBg;
      if (label) label.style.color = idle ? "#fefefe" : chip.dataset.vegaColor;
    } else {
      chip.style.backgroundColor = "#e6e6e6";
      if (label) label.style.color = "#888";
    }
    paintAxis();
  }

  function chipOn(id) {
    var el = document.getElementById(id);
    if (!el) return false;
    if (el.dataset.vegaOff) return el.dataset.vegaOff !== "1";
    return (el.getAttribute("style") || "").indexOf("254, 254, 254") === -1;
  }

  var chartWindowSec = 10;
  var chartSamples = [];
  var chartRaf = 0;
  var TIME_AXIS_IDS = ["34_809", "34_810", "34_811", "34_812", "34_813", "34_814", "34_816"];
  var VOLT_AXIS_IDS = ["34_806", "34_807", "34_808"];

  function chartHost() {
    return document.getElementById("34_859");
  }

  function chartMaxVolt() {
    return chipOn("34_804") ? 9 : 6;
  }

  function chartTimeTicks(sec) {
    if (sec === 5) return [1, 2, 3, 4, 5];
    if (sec === 30) return [5, 10, 15, 20, 25, 30];
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  }

  function clearAxisLabels(kind) {
    var host = chartHost();
    if (!host) return;
    var nodes = host.querySelectorAll("[data-vega-axis='" + kind + "']");
    for (var i = 0; i < nodes.length; i++) nodes[i].parentNode.removeChild(nodes[i]);
  }

  function hideStockAxis(ids) {
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.visibility = "hidden";
    });
  }

  function axisLabelStyle(leftRem, topRem) {
    return "position:absolute;left:" + leftRem + "rem;top:" + topRem + "rem;width:2.1rem;height:1.25rem;margin:0;font-size:0.75rem;font-family:Roboto-Bold,sans-serif;font-weight:700;line-height:1.25rem;color:rgb(114,111,111);z-index:3;pointer-events:none;";
  }

  function ensureChartCanvas() {
    var plot = document.getElementById("34_782");
    if (!plot) return null;
    plot.style.backgroundImage = "none";
    var canvas = plot.querySelector("canvas[data-vega-chart]");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.setAttribute("data-vega-chart", "1");
      canvas.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;";
      plot.appendChild(canvas);
    }
    return canvas;
  }

  function pushChartSample(packet) {
    if (!document.getElementById("34_782")) return;
    var now = Date.now();
    var myo1 = packet && packet.myo1 != null ? packet.myo1 : bleState.myo1;
    var myo2 = packet && packet.myo2 != null ? packet.myo2 : bleState.myo2;
    var vbat = packet && packet.vbat != null ? packet.vbat : bleState.vbat;
    chartSamples.push({
      t: now,
      myo1: adcToMyoVolt(myo1),
      myo2: adcToMyoVolt(myo2),
      battery: adcToCellVolt(vbat)
    });
    var keep = chartWindowSec * 1000 + 800;
    var cut = now - keep;
    while (chartSamples.length && chartSamples[0].t < cut) chartSamples.shift();
    scheduleChartDraw();
  }

  function scheduleChartDraw() {
    if (chartRaf) return;
    chartRaf = window.requestAnimationFrame(function () {
      chartRaf = 0;
      drawChart();
    });
  }

  if (!window.__vegaChartResizeBound) {
    window.__vegaChartResizeBound = true;
    window.addEventListener("resize", function () {
      if (document.getElementById("34_782")) scheduleChartDraw();
    });
  }

  function drawChart() {
    var canvas = ensureChartCanvas();
    if (!canvas) return;
    var plot = canvas.parentElement;
    var w = plot.clientWidth;
    var h = plot.clientHeight;
    if (w < 2 || h < 2) return;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var maxV = chartMaxVolt();
    ctx.save();
    ctx.strokeStyle = "rgba(54,79,100,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var volt = 0; volt <= maxV; volt++) {
      var gy = Math.round(h - (volt / maxV) * h) + 0.5;
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    chartTimeTicks(chartWindowSec).forEach(function (tick) {
      var gx = Math.round((tick / chartWindowSec) * w) + 0.5;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    });
    ctx.stroke();
    ctx.restore();
    var winMs = chartWindowSec * 1000;
    var now = Date.now();
    var t0 = now - winMs;

    function drawSeries(key, color, enabled) {
      if (!enabled) return;
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      var started = false;
      for (var i = 0; i < chartSamples.length; i++) {
        var sample = chartSamples[i];
        if (sample.t < t0 || sample[key] == null) continue;
        var x = ((sample.t - t0) / winMs) * w;
        var y = h - (Math.max(0, Math.min(maxV, sample[key])) / maxV) * h;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      if (started) ctx.stroke();
    }

    drawSeries("myo1", "rgb(247,79,79)", chipOn("34_778"));
    drawSeries("myo2", "rgb(38,112,247)", chipOn("34_780"));
    drawSeries("battery", "rgb(55,90,118)", chipOn("34_804"));
  }

  function paintMonitorReadouts() {
    var myo1 = document.getElementById("34_775");
    var myo2 = document.getElementById("34_776");
    var akb = document.getElementById("34_777");
    var myo1V = adcToMyoVolt(bleState.myo1);
    var myo2V = adcToMyoVolt(bleState.myo2);
    var cellV = adcToCellVolt(bleState.vbat);
    if (myo1 && myo1V != null) myo1.textContent = "MYO-1: " + myo1V.toFixed(1) + " В";
    if (myo2 && myo2V != null) myo2.textContent = "MYO-2: " + myo2V.toFixed(1) + " В";
    if (akb && cellV != null) akb.textContent = "АКБ: " + cellV.toFixed(1) + " В";
  }

  function formatMyoK(value) {
    var n = Number(value);
    if (isNaN(n)) return "—";
    return (Math.round(n * 10) / 10).toFixed(1);
  }

  function paintMonitorSensitivity() {
    var k1 = document.getElementById("34_833");
    var k2 = document.getElementById("34_867");
    if (k1 && bleState.k1 != null) k1.textContent = formatMyoK(bleState.k1);
    if (k2 && bleState.k2 != null) k2.textContent = formatMyoK(bleState.k2);
    ["34_832", "34_866", "34_833", "34_867", "34_834", "34_868"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.cursor = "pointer";
    });
  }

  function openMyoSensitivity(sensor) {
    if (sensor !== "1" && sensor !== "2") return;
    editingSensor = sensor;
    pendingMode = "";
    openStub(
      "Чувствительность MYO датчика " + sensor,
      "Введите значение параметра MYO-" + sensor,
      "Формат: 0.4",
      "Отправить",
      "Формат: цифра.цифра (0.0 ... 5.0)",
      true
    );
    var field = document.querySelector("#vega-stub [data-vega-stub-field]");
    if (field) {
      var current = sensor === "1" ? bleState.k1 : bleState.k2;
      if (current != null) {
        field.value = formatMyoK(current);
        field.dataset.vegaLast = field.value;
      }
    }
  }

  function sensitivityFieldOf(start) {
    var node = start && start.nodeType === 1 ? start : start && start.parentElement;
    while (node && node !== document.body) {
      if (node.id === "34_832" || node.id === "34_833" || node.id === "34_834") return "1";
      if (node.id === "34_866" || node.id === "34_867" || node.id === "34_868") return "2";
      if (node.id === "34_861" || node.id === "34_862") {
        var text = node.innerText || "";
        if (text.indexOf("MYO-2") !== -1) return "2";
        if (text.indexOf("MYO-1") !== -1) return "1";
      }
      node = node.parentElement;
    }
    return "";
  }

  function paintAxis() {
    if (!chartHost()) return;
    hideStockAxis(TIME_AXIS_IDS);
    hideStockAxis(VOLT_AXIS_IDS);
    ensureChartCanvas();
    paintVoltAxis();
    paintTimeAxis(chartWindowSec);
    scheduleChartDraw();
  }

  function plotVoltRangeRem() {
    var host = chartHost();
    var plot = document.getElementById("34_782");
    if (!host || !plot) return null;
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    if (rem < 1) rem = 16;
    var hostRect = host.getBoundingClientRect();
    var plotRect = plot.getBoundingClientRect();
    var top = (plotRect.top - hostRect.top) / rem;
    // clientHeight = область canvas (без нижней рамки), как в drawChart
    return {
      top: top,
      bottom: top + plot.clientHeight / rem
    };
  }

  function paintVoltAxis() {
    var host = chartHost();
    if (!host) return;
    clearAxisLabels("volt");
    var maxV = chartMaxVolt();
    var range = plotVoltRangeRem();
    var topY = range ? range.top : 0;
    var botY = range ? range.bottom : 15.25;
    var span = botY - topY;
    var labelH = 1.25;
    for (var v = 0; v <= maxV; v++) {
      var el = document.createElement("p");
      el.setAttribute("data-vega-axis", "volt");
      var tick = botY - (v / maxV) * span;
      var y = tick - labelH / 2;
      el.style.cssText = axisLabelStyle(0.05, y);
      el.style.textAlign = "left";
      el.textContent = String(v);
      host.appendChild(el);
    }
  }

  function paintTimeAxis(seconds) {
    var host = chartHost();
    if (!host) return;
    var sec = Number(seconds) || 10;
    chartWindowSec = sec;
    clearAxisLabels("time");
    hideStockAxis(TIME_AXIS_IDS);
    var values = chartTimeTicks(sec);
    var gridLeft = 1.5625;
    var gridWidth = 18.6875;
    var y = 15.0625;
    values.forEach(function (value) {
      var el = document.createElement("p");
      el.setAttribute("data-vega-axis", "time");
      var x = gridLeft + gridWidth * (value / sec) - 0.7;
      el.style.cssText = axisLabelStyle(x, y);
      el.style.textAlign = "center";
      el.textContent = String(value);
      host.appendChild(el);
    });
    scheduleChartDraw();
  }

  function selectTime(name) {
    var labels = document.querySelectorAll("p");
    for (var i = 0; i < labels.length; i++) {
      var text = normalize(labels[i].textContent);
      if (text !== "5 сек" && text !== "10 сек" && text !== "30 сек") continue;
      var chip = labels[i].parentElement;
      if (!chip) continue;
      var on = text === name;
      chip.style.backgroundColor = on ? "rgb(55,90,118)" : "#fefefe";
      labels[i].style.color = on ? "#fefefe" : "rgb(70,68,68)";
    }
    var sec = name === "5 сек" ? 5 : name === "30 сек" ? 30 : 10;
    paintTimeAxis(sec);
  }

  function chipOf(target) {
    var node = target;
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("height: 2.375rem") !== -1 && style.indexOf("width: 4.5625rem") !== -1 && style.indexOf("border-radius: 0.875rem") !== -1) return node;
      node = node.parentElement;
    }
    return null;
  }

  function bindTrigger() {
    var dot = document.getElementById("34_815");
    if (!dot) return;
    dot.style.backgroundImage = "none";
    dot.style.backgroundColor = "rgb(180,180,180)";
    dot.style.borderRadius = "50%";
  }

  function docCard(start) {
    var node = start && start.nodeType === 1 ? start : start && start.parentElement;
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("width: 6.125rem") !== -1 && style.indexOf("height: 10.625rem") !== -1) {
        var text = normalize(node.innerText);
        if (text.indexOf("О приложении") !== -1 || text.indexOf("О программе") !== -1 || text.indexOf("О протезе") !== -1) return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function bindDocCards() {
    var nodes = document.querySelectorAll("div");
    for (var i = 0; i < nodes.length; i++) {
      if (docCard(nodes[i]) !== nodes[i]) continue;
      nodes[i].style.cursor = "pointer";
    }
  }

  function addProfileCard(start) {
    var node = start && start.nodeType === 1 ? start : start && start.parentElement;
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("width: 20rem") !== -1 && style.indexOf("height: 13.125rem") !== -1 && normalize(node.innerText).indexOf("Добавить профиль протеза") !== -1) return node;
      node = node.parentElement;
    }
    return null;
  }

  var PRESS_LABELS = {
    "Отмена": 1,
    "Сохранить": 1,
    "Вход": 1,
    "Выйти из сервисного режима": 1,
    "Загрузить схваты": 1,
    "Сброс настроек": 1,
    "Обновить настройки протеза": 1,
    "Добавить документ": 1,
    "Перейти": 1,
    "Поделиться": 1,
    "Добавить профиль протеза": 1,
    "5 сек": 1,
    "10 сек": 1,
    "30 сек": 1,
    "MYO-1": 1,
    "MYO-2": 1,
    "АКБ": 1,
    "Жест Коза": 1,
    "Жест Джамбо": 1,
    "Схват Ключа": 1,
    "Список устройств": 1,
    "Выбрать": 1,
    "Отключить": 1,
    "Отправить": 1,
    "Пользовательский режим": 1,
    "Сервисный режим протеза": 1,
    "Расширенные настройки": 1,
    "Дополнительные функции": 1,
    "Игра \"Lost Vega\"": 1,
    "Персонализация": 1,
    "Параметры устройств": 1,
    "Параметры беспроводной связи": 1,
    "Лицензионные соглашения": 1,
    "Сохраненные пинкоды": 1
  };

  function pencilOf(start) {
    var node = start && start.nodeType === 1 ? start : start && start.parentElement;
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("e27625e41c74b6e9f26c7b45f6bc05395977f62c") !== -1) {
        var card = node.parentElement;
        if (card && (card.id === "34_861" || card.id === "34_862")) return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function pencilSensor(pencil) {
    var text = pencil && pencil.parentElement ? pencil.parentElement.innerText : "";
    if (text.indexOf("MYO-2") !== -1) return "2";
    if (text.indexOf("MYO-1") !== -1) return "1";
    return "";
  }

  function bindPencils() {
    ["34_834", "34_868"].forEach(function (id) {
      var icon = document.getElementById(id);
      if (icon) icon.style.cursor = "pointer";
    });
  }

  function bindSettingsRows() {
    var host = document.getElementById("35_395");
    if (!host) return;
    var rows = host.querySelectorAll("p");
    for (var i = 0; i < rows.length; i++) rows[i].style.cursor = "pointer";
  }

  function headerIconInfo(start) {
    var node = start && start.nodeType === 1 ? start : start && start.parentElement;
    var shell = null;
    var kind = "";
    while (node && node !== document.body) {
      var style = node.getAttribute("style") || "";
      if (style.indexOf("048714f41f6a2ee43d002635a94f596ed8f94b7c") !== -1) kind = "ble";
      if (style.indexOf("953999f3aefcce454ce665b5493f1ae4d5842efd") !== -1) kind = "bell";
      if (style.indexOf("width: 3.125rem") !== -1 && style.indexOf("height: 3.1875rem") !== -1) shell = node;
      node = node.parentElement;
    }
    return kind && shell ? { shell: shell, kind: kind } : null;
  }

  function headerIcon(start) {
    var info = headerIconInfo(start);
    return info ? info.shell : null;
  }

  function isDisStatusHit(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute("data-vega-dis-status") === "1") return true;
      if (node.id && DIS_STATUS_BTNS.indexOf(node.id) !== -1) return true;
      node = node.parentElement;
    }
    return false;
  }

  function isSheetGrabHit(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute("data-vega-sheet-grab") === "1") return true;
      var style = node.getAttribute && node.getAttribute("style") || "";
      if (style.indexOf("height: 0.1875rem") !== -1 && style.indexOf("width: 2.8125rem") !== -1) return true;
      node = node.parentElement;
    }
    return false;
  }

  function bindHeaderIcons() {
    var nodes = document.querySelectorAll("div");
    for (var i = 0; i < nodes.length; i++) {
      var icon = headerIcon(nodes[i]);
      if (icon) icon.style.cursor = "pointer";
    }
  }

  function pressTarget(start) {
    var node = start && start.nodeType === 1 ? start : start && start.parentElement;
    var mapArea = document.getElementById("vega-map-scroll");
    if (mapArea && node && mapArea.contains(node)) return null;
    if (node && node.closest && node.closest(".gm-legend")) return null;
    var lvView = document.getElementById("vega-lost-vega");
    if (lvView && node && lvView.contains(node)) {
      return node.closest ? node.closest("[data-lv-action]") : null;
    }
    var pencil = pencilOf(node);
    if (pencil) return pencil;
    var icon = headerIcon(node);
    if (icon) return icon;
    var card = docCard(node);
    if (card) return card;
    var profileCard = addProfileCard(node);
    if (profileCard) return profileCard;
    var best = null;
    while (node && node !== document.body) {
      if (node.hasAttribute && node.hasAttribute("data-vega-scrim")) return null;
      if (node.id === "vega-stub") break;
      if (isCheckShell(node) && !isCheckShell(node.parentElement)) return node;
      if (node.getAttribute && node.getAttribute("data-vega-up") === "1") return node;
      if (node.tagName === "BUTTON") return node;
      var style = node.getAttribute("style") || "";
      if (style.indexOf("pointer-events: none") !== -1) {
        node = node.parentElement;
        continue;
      }
      if (style.indexOf("width: 3.875rem") !== -1 && style.indexOf("height: 3.875rem") !== -1) return node;
      if (style.indexOf("width: 3.625rem") !== -1 && style.indexOf("height: 3.625rem") !== -1) return node;
      if (style.indexOf("width: 4.5625rem") !== -1 && style.indexOf("height: 2.375rem") !== -1) return node;
      if (style.indexOf("width: 3.3125rem") !== -1 && style.indexOf("height: 1.75rem") !== -1) return node;
      if (style.indexOf("width: 1.25rem") !== -1 && style.indexOf("height: 1.25rem") !== -1 && node.previousElementSibling) {
        var prevStyle = node.previousElementSibling.getAttribute("style") || "";
        if (prevStyle.indexOf("width: 3.3125rem") !== -1 && prevStyle.indexOf("height: 1.75rem") !== -1) return node.previousElementSibling;
      }
      if (node.id === "35_459") return node;
      var box = inRem(node.getBoundingClientRect());
      var text = normalize(node.innerText);
      var known = (ROUTES[text] || PRESS_LABELS[text] || gripPresetByName(text)) && box.w >= 1.2 && box.w <= 22.6 && box.h >= 1.2 && box.h <= 12;
      var serviceRow = inServiceParams(node) && node.tagName === "P" && box.w >= 8 && box.h >= 1.2 && box.h <= 3;
      if (known || serviceRow) best = node;
      node = node.parentElement;
    }
    var bar = editorBar(start);
    if (bar && (!best || bar.contains(best))) return best && best.tagName === "BUTTON" ? best : bar;
    return best;
  }

  var pressedEl = null;

  function releasePress() {
    if (!pressedEl) return;
    var el = pressedEl;
    pressedEl = null;
    el.classList.remove("is-down");
    if (el.getAttribute("data-vega-press") === "check") {
      el.classList.remove("is-pop");
      void el.offsetWidth;
      el.classList.add("is-pop");
    }
  }

  document.addEventListener("pointerdown", function (event) {
    if (event.button && event.button !== 0) return;
    var el = pressTarget(event.target);
    if (!el) return;
    if (pressedEl && pressedEl !== el) pressedEl.classList.remove("is-down");
    var kind = isCheckShell(el) ? "check" : "button";
    el.setAttribute("data-vega-press", kind);
    el.classList.add("is-down");
    pressedEl = el;
  }, true);

  document.addEventListener("pointerup", releasePress, true);
  document.addEventListener("pointercancel", releasePress, true);

  scrim.addEventListener("click", hideOverlays);

  document.addEventListener("click", function (event) {
    if (event.target === scrim) return;
    var lvView = document.getElementById("vega-lost-vega");
    if (lvView && lvView.style.display !== "none" && (event.target === lvView || lvView.contains(event.target))) {
      var lvBtn = event.target.closest ? event.target.closest("[data-lv-action]") : null;
      if (lvBtn) {
        var act = lvBtn.getAttribute("data-lv-action");
        if (act === "exit") closeLostVega();
        else if (act === "pause") toggleLostVegaPause();
        else if (act === "start") {
          if (lostVega.state === "paused") toggleLostVegaPause();
          else startLostVegaRound();
        }
      }
      return;
    }
    var openLv = event.target && event.target.closest ? event.target.closest("[data-vega-open-lost-vega]") : null;
    if (openLv) {
      openLostVega();
      return;
    }
    var gripView = document.getElementById("vega-grip-view");
    if (gripView && gripView.style.display !== "none" && (event.target === gripView || gripView.contains(event.target))) {
      hideOverlays();
      return;
    }
    var manualView = document.getElementById("vega-manual-view");
    if (manualView && manualView.style.display !== "none" && manualView.contains(event.target)) {
      var closer = event.target;
      while (closer && closer !== manualView) {
        if (closer.getAttribute && closer.getAttribute("data-vega-manual-close") === "1") {
          hideOverlays();
          return;
        }
        closer = closer.parentElement;
      }
      return;
    }
    if (event.target && event.target.getAttribute && event.target.getAttribute("data-vega-number")) return;
    if (event.target && (event.target.tagName === "SELECT" || event.target.tagName === "OPTION" || event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA")) return;

    if (isSheetGrabHit(event.target)) {
      hideOverlays();
      return;
    }

    var mapScroll = document.getElementById("vega-map-scroll");
    if (mapScroll && event.target && mapScroll.contains(event.target)) {
      if (gripMapMoved) return;
      var circleHit = event.target;
      while (circleHit && circleHit !== mapScroll && (!circleHit.getAttribute || !circleHit.getAttribute("data-vega-map-circle"))) {
        circleHit = circleHit.parentElement;
      }
      if (circleHit && circleHit !== mapScroll && circleHit.getAttribute("data-vega-map-circle")) {
        openMapGripPhoto(circleHit.getAttribute("data-vega-map-circle"));
      }
      return;
    }
    if (event.target && event.target.closest && event.target.closest(".gm-legend")) return;

    var label = "";
    var node = event.target;
    while (node && node !== document.body) {
      if (node.tagName === "P" || node.tagName === "SPAN") {
        label = normalize(node.textContent);
        if (label) break;
      }
      node = node.parentElement;
    }

    if (isDisStatusHit(event.target) && (label === "Отключить" || label === "Подключен" || label === "Подключено" || label === "Заблокирован" || !label)) {
      if (prosthesisConnected()) disconnectProsthesis();
      return;
    }

    var pinSave = event.target;
    while (pinSave && pinSave !== document.body) {
      if (pinSave.getAttribute && pinSave.getAttribute("data-vega-pin-save") === "1") {
        saveSavedPin();
        return;
      }
      pinSave = pinSave.parentElement;
    }

    if (label === "Сохранить") {
      if (editingParam) saveParam();
      else hideOverlays();
      return;
    }

    if (label === "Отправить") {
      if (pendingMode) {
        var mode = pendingMode;
        pendingMode = "";
        hideOverlays();
        bleRequest({ cmd: "mode", mode: mode });
        return;
      }
      if (editingSensor) {
        var sensorField = document.querySelector("#vega-stub [data-vega-stub-field]");
        var sensorValue = sensorField ? cleanMyoKInput(String(sensorField.value).trim()) : "";
        if (!isMyoKFormat(sensorValue)) {
          toast("Формат: цифра.цифра (например 0.4)");
          return;
        }
        var parsedK = Math.round(Number(sensorValue) * 10) / 10;
        var sensor = editingSensor;
        editingSensor = "";
        hideOverlays();
        bleRequest({ cmd: "set_k", sensor: Number(sensor), value: parsedK, k1: bleState.k1, k2: bleState.k2 });
        return;
      }
      if (!saveGripLoad()) return;
      editingParam = null;
      hideOverlays();
      return;
    }

    if (label === "Отмена") {
      editingParam = null;
      pendingMode = "";
      editingSensor = "";
      hideOverlays();
      return;
    }

    if (label === "Вход") {
      submitPassword();
      return;
    }

    if (label === "Выйти из сервисного режима") {
      exitServiceMode();
      return;
    }

    var contactAction = event.target;
    while (contactAction && contactAction !== document.body) {
      if (contactAction.getAttribute && contactAction.getAttribute("data-vega-contact")) break;
      contactAction = contactAction.parentElement;
    }
    if (contactAction && contactAction !== document.body) {
      if (contactAction.getAttribute("data-vega-contact") === "share") copyClinicMap();
      else window.open("https://mpometallist.ru/", "_blank", "noopener");
      return;
    }

    if (label === "Перейти") {
      window.open("https://mpometallist.ru/", "_blank", "noopener");
      return;
    }

    if (label === "Поделиться" || label === "Поделится") {
      copyClinicMap();
      return;
    }

    var manualCard = docCard(event.target);
    if (manualCard) {
      var manualText = normalize(manualCard.innerText);
      if (manualText.indexOf("О приложении") !== -1 || manualText.indexOf("О программе") !== -1) openAppGuide();
      else if (manualText.indexOf("О протезе") !== -1) openProsthesisManual();
      return;
    }

    if (label === "Добавить документ") return;

    var header = headerIconInfo(event.target);
    if (header) {
      if (header.kind === "ble") openProsthesisChooser();
      return;
    }

    if (label === "Добавить профиль протеза" || addProfileCard(event.target)) {
      openDevicePicker();
      return;
    }

    if (label === "Переключить в пользовательский режим" || label === "Пользовательский режим") {
      confirmMode("user");
      return;
    }

    if (label === "Переключить в сервисный режим" || label === "Сервисный режим протеза") {
      confirmMode("service");
      return;
    }

    if (label === "Обновить настройки протеза") {
      if (!prosthesisServiceMode()) return;
      bleRequest({ cmd: "read_myo" });
      return;
    }

    if (label === "Сброс настроек") {
      if (!prosthesisServiceMode()) return;
      resetParams();
      return;
    }

    var paramRow = serviceParamRow(event.target);
    if (paramRow) {
      openParam(paramRow);
      return;
    }

    var sensitivitySensor = sensitivityFieldOf(event.target) || (pencilOf(event.target) ? pencilSensor(pencilOf(event.target)) : "");
    if (sensitivitySensor) {
      openMyoSensitivity(sensitivitySensor);
      return;
    }

    if (label === "Загрузить схваты") {
      openGripLoad();
      return;
    }

    if (label === "5 сек" || label === "10 сек" || label === "30 сек") {
      selectTime(label);
      return;
    }

    var chip = chipOf(event.target);
    if (chip && (label === "MYO-1" || label === "MYO-2" || label === "АКБ")) {
      if (!chip.dataset.vegaReady) {
        chip.dataset.vegaReady = "1";
        chip.dataset.vegaOff = (chip.getAttribute("style") || "").indexOf("254, 254, 254") !== -1 ? "1" : "0";
      }
      paintChip(chip, chip.dataset.vegaOff === "1");
      paintAxis();
      return;
    }

    var mapCircle = event.target;
    while (mapCircle && mapCircle !== document.body && (!mapCircle.getAttribute || !mapCircle.getAttribute("data-vega-map-circle"))) {
      mapCircle = mapCircle.parentElement;
    }
    if (mapCircle && mapCircle !== document.body && mapCircle.getAttribute("data-vega-map-circle")) {
      openMapGripPhoto(mapCircle.getAttribute("data-vega-map-circle"));
      return;
    }

    var mapBtn = event.target;
    while (mapBtn && mapBtn !== document.body && (!mapBtn.getAttribute || !mapBtn.getAttribute("data-vega-map-zoom"))) {
      mapBtn = mapBtn.parentElement;
    }
    if (mapBtn && mapBtn !== document.body && mapBtn.getAttribute("data-vega-map-zoom")) {
      zoomGripMap(mapBtn.getAttribute("data-vega-map-zoom"));
      return;
    }

    var libraryCard = event.target;
    while (libraryCard && libraryCard !== document.body) {
      if (libraryCard.getAttribute && libraryCard.getAttribute("data-vega-grip-card")) break;
      libraryCard = libraryCard.parentElement;
    }
    if (libraryCard && libraryCard !== document.body && libraryCard.getAttribute("data-vega-grip-card")) {
      openGripPhoto(libraryCard.getAttribute("data-vega-grip-card"));
      return;
    }

    if (devHeaderHit(event.target)) {
      devOpen = !devOpen;
      layoutService();
      return;
    }

    var bar = editorBar(event.target);
    if (bar) {
      var hadMenu = !!bar.querySelector("[data-vega-menu]");
      closeMenus();
      if (!hadMenu) openFingerMenu(bar);
      return;
    }
    closeMenus();

    if (label === "Список устройств") {
      openProsthesisChooser();
      return;
    }

    if (label === "Выбрать") {
      hideOverlays();
      return;
    }

    var file = findRoute(event.target);
    if (file) {
      go(file);
      return;
    }

    if (isUpButton(event.target)) {
      [document.scrollingElement, document.documentElement, document.body].forEach(function (el) {
        if (el && typeof el.scrollTo === "function") el.scrollTo({ top: 0, behavior: "smooth" });
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (isDeviceCard(event.target)) {
      openSheet("Информация об устройстве");
    }
  });

  function mountPage() {
    collectSheets();
    initPassword();
    wrapDevChevron();
    ensureExitButton();
    ensureDevTools();
    layoutService();
    paintParamValues();
    bindSwitches();
    bindChecks();
    bindDocCards();
    paintAppVersion();
    paintLockedNav();
    fitAdvancedSettingsButton();
    var profileNodes = document.querySelectorAll("#vega-root div");
    for (var profileIndex = 0; profileIndex < profileNodes.length; profileIndex++) {
      if (addProfileCard(profileNodes[profileIndex]) === profileNodes[profileIndex]) profileNodes[profileIndex].style.cursor = "pointer";
    }
    bindHeaderIcons();
    bindTrigger();
    bindPencils();
    bindSettingsRows();
    mountSavedPins();
    paintAxis();
    paintMonitorTabBar();
    paintMonitorSensitivity();
    renderGripLibrary();
    bindGripScroll();
    mountGripMap();
    hideIconBesideNotification();
    ensureUpButton();
    paintLink();
  }

  var pageQuiet = false;
  var screenName = location.pathname.split("/").pop() || "";

  function showPage(file) {
    return fetch(file, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("Не удалось открыть экран");
      return response.text();
    }).then(function (html) {
      var parsed = new DOMParser().parseFromString(html, "text/html");
      var blocks = document.head.querySelectorAll("style:not(#vega-page-style)");
      for (var i = 0; i < blocks.length; i++) blocks[i].parentNode.removeChild(blocks[i]);
      var styleHost = document.getElementById("vega-page-style");
      if (!styleHost) {
        styleHost = document.createElement("style");
        styleHost.id = "vega-page-style";
        document.head.appendChild(styleHost);
      }
      var css = "";
      var incoming = parsed.querySelectorAll("style");
      for (var s = 0; s < incoming.length; s++) css += incoming[s].textContent;
      styleHost.textContent = css;
      screenName = file;
      var root = ensureRoot();
      root.innerHTML = "";
      var nodes = parsed.body.childNodes;
      for (var n = 0; n < nodes.length; n++) {
        if (nodes[n].tagName === "SCRIPT") continue;
        root.appendChild(document.importNode(nodes[n], true));
      }
      document.title = parsed.title || document.title;
      document.body.scrollTop = 0;
      mountPage();
    }).catch(function (error) {
      toast(error && error.message ? error.message : "Не удалось открыть экран", 8000);
    });
  }

  window.addEventListener("popstate", function () {
    var name = location.pathname.split("/").pop();
    if (!name || name.indexOf(".html") === -1) return;
    pageQuiet = true;
    showPage(name).then(function () { pageQuiet = false; }, function () { pageQuiet = false; });
  });

  mountPage();
  try {
    var savedBleError = sessionStorage.getItem("vega-ble-error");
    if (savedBleError) {
      sessionStorage.removeItem("vega-ble-error");
      toast(savedBleError, 12000);
    }
  } catch (e) {}
  window.addEventListener("beforeunload", function (event) {
    if (!prosthesisConnected()) return;
    event.preventDefault();
    event.returnValue = "Соединение с протезом может быть потеряно.";
    return event.returnValue;
  });
  bleRequest({ cmd: "hello" });
  function bindGripScroll() {
    var row = document.getElementById("vega-grips");
    if (!row) return;
    var drag = { on: false, x: 0, left: 0, moved: false };
    row.style.cursor = "grab";
    row.addEventListener("pointerdown", function (event) {
      if (event.pointerType && event.pointerType !== "mouse") return;
      if (event.button && event.button !== 0) return;
      drag.on = true;
      drag.moved = false;
      drag.x = event.clientX;
      drag.left = row.scrollLeft;
    });
    row.addEventListener("pointermove", function (event) {
      if (!drag.on) return;
      var dx = event.clientX - drag.x;
      if (Math.abs(dx) > 6) {
        drag.moved = true;
        row.style.cursor = "grabbing";
        if (pressedEl && row.contains(pressedEl)) releasePress();
      }
      if (!drag.moved) return;
      row.scrollLeft = drag.left - dx;
    });
    function endDrag() {
      drag.on = false;
      row.style.cursor = "grab";
    }
    row.addEventListener("pointerup", endDrag);
    row.addEventListener("pointercancel", endDrag);
    row.addEventListener("wheel", function (event) {
      if (row.scrollWidth <= row.clientWidth + 1) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      row.scrollLeft += event.deltaY;
      event.preventDefault();
    }, { passive: false });
    row.addEventListener("click", function (event) {
      if (!drag.moved) return;
      event.stopPropagation();
      event.preventDefault();
      drag.moved = false;
    }, true);
  }
})();
