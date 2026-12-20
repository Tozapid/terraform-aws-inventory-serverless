// The API of the static demo: lambda/lambda_app.py as the page sees it, over
// the examples of seed/boxes.json. Photos a visitor adds stay in their
// browser; nothing recognizes them, and the log of recognition is made up.
(function () {
  "use strict";

  const { site, serve, ApiError, refuse, hex, files } = window.StaticDemo;

  const NUMBER = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,40})$/;
  const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

  // The messages of the Lambda: the Russian text is the key.
  const LANGUAGES = ["en", "fr", "it"];
  const MESSAGES = {
    "Не найдено": ["Not found", "Introuvable", "Non trovato"],
    "Коробку уже изменили. Обновите карточку и повторите.": ["Someone has already changed this box. Reload the card and try again.", "Ce carton a déjà été modifié. Rechargez la fiche et réessayez.", "Questa scatola è già stata modificata. Ricarica la scheda e riprova."],
    "Внутренняя ошибка": ["Internal error", "Erreur interne", "Errore interno"],
    "Коробка с таким номером уже есть": ["A box with this number already exists", "Un carton porte déjà ce numéro", "Esiste già una scatola con questo numero"],
    "Коробка не найдена": ["Box not found", "Carton introuvable", "Scatola non trovata"],
    "Нужна фотография JPEG, PNG или WebP": ["A JPEG, PNG or WebP photo is needed", "Il faut une photo JPEG, PNG ou WebP", "Serve una foto JPEG, PNG o WebP"],
    "Файл ещё не загружен": ["The file has not been uploaded yet", "Le fichier n’est pas encore envoyé", "Il file non è ancora stato caricato"],
    "Номер: буквы, цифры, точка, подчёркивание и дефис, до 41 символа": ["Number: letters, digits, dot, underscore and hyphen, up to 41 characters", "Numéro : lettres, chiffres, point, tiret bas et tiret, jusqu’à 41 caractères", "Numero: lettere, cifre, punto, trattino basso e trattino, fino a 41 caratteri"],
    "{field} должно быть текстом": ["{field} must be text", "{field} doit être du texte", "{field} deve essere testo"],
    "{field} длиннее {limit} символов": ["{field} is longer than {limit} characters", "{field} dépasse {limit} caractères", "{field} supera {limit} caratteri"],
    "Описание": ["Description", "Description", "Descrizione"],
    "Содержимое": ["Contents", "Contenu", "Contenuto"],
    "Номер": ["Number", "Numéro", "Numero"],
    "Комментарий": ["Comment", "Commentaire", "Commento"],
    "Такой записи в истории нет": ["There is no such history entry", "Cette entrée d’historique n’existe pas", "Questa voce della cronologia non esiste"],
    "Коробка с таким номером лежит в корзине. Восстановите её или удалите навсегда в настройках.": ["A box with this number is in the trash. Restore it or delete it for good in the settings.", "Un carton portant ce numéro est dans la corbeille. Restaurez-le ou supprimez-le définitivement dans les paramètres.", "Una scatola con questo numero è nel cestino. Ripristinala o eliminala definitivamente nelle impostazioni."],
    "В корзине нет такой коробки": ["There is no such box in the trash", "Ce carton n’est pas dans la corbeille", "Questa scatola non è nel cestino"],
  };
  const word = (text) => {
    const index = LANGUAGES.indexOf(document.documentElement.lang);
    return index >= 0 && MESSAGES[text] ? MESSAGES[text][index] : text;
  };
  const fail = (status, text, values = {}) => {
    throw new ApiError(status, undefined, word(text).replace(/\{(\w+)\}/g, (match, key) => (key in values ? word(String(values[key])) : match)));
  };

  const now = () => new Date().toISOString();
  const fold = (text) => String(text || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();

  // Data ---------------------------------------------------------------------

  const entryOf = (at, by, before, after, note, more) => ({ id: `${at}#${hex(4)}`, at, by, field: "contents", before, after, note: note || "", ...more });

  function seed(start) {
    const stamp = (days) => new Date(start - days * 86400000).toISOString();
    const data = { boxes: {}, trash: {}, drafts: {} };
    site.seed.boxes.forEach((box) => {
      const history = box.history || [];
      const days = history.map((entry) => entry.days);
      data.boxes[box.number] = {
        number: box.number, description: box.description, contents: box.contents, hidden_text: box.hidden || "",
        photo: box.photo ? `seed/photos/${box.photo}.jpg` : "", thumb: box.photo ? `seed/photos/${box.photo}-thumb.jpg` : "",
        created_at: stamp(days.length ? Math.max(...days) : 1), updated_at: stamp(days.length ? Math.min(...days) : 1),
        updated_by: site.email, version: 1 + history.length,
        history: history.map((entry) => entryOf(stamp(entry.days), site.email, entry.before, entry.after, entry.note))
          .sort((a, b) => b.id.localeCompare(a.id)),
      };
    });
    return data;
  }

  // The examples are files of the demo, the photos of a visitor are in the browser.
  const photoUrl = (key) => (key ? (files.has(key) ? files.url(key) : `/media/${key}`) : "");

  function preview(text) {
    const flat = String(text || "").replace(/\s+/g, " ").trim();
    return flat.length <= 160 ? flat : flat.slice(0, 159).trimEnd() + "…";
  }

  const card = (box) => ({
    number: box.number, description: box.description, contents: box.contents, contents_preview: preview(box.contents),
    has_photo: Boolean(box.photo), thumb_url: photoUrl(box.thumb || box.photo), photo_url: photoUrl(box.photo),
    created_at: box.created_at, updated_at: box.updated_at, updated_by: box.updated_by, version: box.version,
  });

  const expiry = () => new Date(Date.now() + 3600000).toISOString();
  const detail = (box) => ({ ...card(box), hidden_text: box.hidden_text, urls_expire_at: expiry() });

  function number(value) {
    if (typeof value !== "string" || !NUMBER.test(value)) fail(400, "Номер: буквы, цифры, точка, подчёркивание и дефис, до 41 символа");
    return value;
  }

  function text(value, limit, field, strip = true) {
    if (value === null || value === undefined) return "";
    if (typeof value !== "string") fail(400, "{field} должно быть текстом", { field });
    let clean = value.replace(/\r\n/g, "\n");
    if (strip) clean = clean.trim();
    if (clean.length > limit) fail(400, "{field} длиннее {limit} символов", { field, limit });
    return clean;
  }

  const boxOf = (data, value) => data.boxes[number(value)] || fail(404, "Коробка не найдена");
  const trashOf = (data, value) => data.trash[number(value)] || fail(404, "В корзине нет такой коробки");

  // The list -------------------------------------------------------------------

  // "A-9" before "A-10", "12" before "12a" before "13", plain numbers first.
  function naturalOrder(a, b) {
    const parts = (box) => box.number.toLowerCase().split(/(\d+)/).filter(Boolean);
    const [left, right] = [parts(a), parts(b)];
    for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
      const [one, two] = [left[index], right[index]];
      const digits = [/^\d/.test(one), /^\d/.test(two)];
      if (digits[0] !== digits[1]) return digits[0] ? -1 : 1;
      if (digits[0] && Number(one) !== Number(two)) return Number(one) - Number(two);
      if (one !== two) return one < two ? -1 : 1;
    }
    return left.length - right.length;
  }

  // The first line of the description without Markdown.
  function title(box) {
    const line = box.description.split("\n").map((part) => part.trim()).find(Boolean) || "";
    return line.replace(/^#{1,6}\s+/, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").trim();
  }

  function list(data, query) {
    const words = (fold(query.get("q")).match(/[\p{L}\p{N}_.-]{1,40}/gu) || []).slice(0, 8);
    const has = (...parts) => words.every((part) => fold(parts.join("\n")).includes(part));
    const found = [];
    Object.values(data.boxes).forEach((box) => {
      if (has(box.number, box.description, box.contents, box.hidden_text)) found.push([box, false]);
      else if (query.get("history") === "1" && box.history.some((entry) => has(box.number, entry.note, entry.before, entry.after))) found.push([box, true]);
    });
    found.sort(([a], [b]) => naturalOrder(a, b));
    const sort = query.get("sort");
    if (sort === "name") found.sort(([a], [b]) => !title(a) - !title(b) || fold(title(a)).localeCompare(fold(title(b))));
    if (sort === "updated" || sort === "created") found.sort(([a], [b]) => b[`${sort}_at`].localeCompare(a[`${sort}_at`]));
    const limit = Math.min(Math.max(Number(query.get("limit")) || 60, 1), 100);
    const start = Number(query.get("cursor")) || 0;
    return {
      items: found.slice(start, start + limit).map(([box, byHistory]) => ({ ...card(box), ...(byHistory ? { history_match: true } : {}) })),
      next_cursor: start + limit < found.length ? String(start + limit) : null,
      urls_expire_at: expiry(),
    };
  }

  // Changes ----------------------------------------------------------------------

  function create(data, body) {
    const id = number(body.number);
    const description = text(body.description, 4000, "Описание");
    const contents = text(body.contents, 20000, "Содержимое");
    if (data.trash[id]) fail(409, "Коробка с таким номером лежит в корзине. Восстановите её или удалите навсегда в настройках.");
    if (data.boxes[id]) fail(409, "Коробка с таким номером уже есть");
    const at = now();
    const box = {
      number: id, description, contents, hidden_text: "", photo: "", thumb: "",
      created_at: at, updated_at: at, updated_by: site.email, version: 1,
      history: contents ? [entryOf(at, site.email, "", contents, "Создание коробки")] : [],
    };
    data.boxes[id] = box;
    delete data.drafts[""];
    return detail(box);
  }

  function update(data, id, body) {
    const box = boxOf(data, id);
    const description = text(body.description, 4000, "Описание");
    const contents = text(body.contents, 20000, "Содержимое");
    const note = text(body.note, 500, "Комментарий");
    if (Number(body.version) !== box.version) fail(409, "Коробку уже изменили. Обновите карточку и повторите.");
    const at = now();
    if (contents !== box.contents) box.history.unshift(entryOf(at, site.email, box.contents, contents, note));
    Object.assign(box, { description, contents, updated_at: at, updated_by: site.email, version: box.version + 1 });
    delete data.drafts[box.number];
    return detail(box);
  }

  function draft(data, id, body) {
    data.drafts[id] = {
      new: !id, number: id || text(body.number, 41, "Номер", false),
      description: text(body.description, 4000, "Описание", false), contents: text(body.contents, 20000, "Содержимое", false),
      note: text(body.note, 500, "Комментарий", false), version: Math.max(Number(body.version) || 0, 0), saved_at: now(),
    };
    return data.drafts[id];
  }

  // Photos ---------------------------------------------------------------------------

  const keysOf = (box) => [box.photo, box.thumb, ...box.history.flatMap((entry) => [entry.photo_before, entry.thumb_before, entry.photo_after, entry.thumb_after])];

  // The photos that neither the card nor its history shows go.
  async function cleanUp(box) {
    const kept = new Set(keysOf(box));
    for (const key of [...files.kept.keys()]) {
      if (key.startsWith(`boxes/${box.number}/`) && !kept.has(key)) await files.drop(key);
    }
  }

  function presign(data, id, body) {
    const box = boxOf(data, id);
    if (!PHOTO_TYPES[body.content_type]) fail(400, "Нужна фотография JPEG, PNG или WebP");
    const token = hex(16);
    const post = (kind, type) => {
      const key = `boxes/${box.number}/${kind}/${token}.${PHOTO_TYPES[type]}`;
      return { url: "/api/upload", fields: { key }, key };
    };
    return { original: post("original", body.content_type), thumb: post("thumb", "image/jpeg") };
  }

  async function completePhoto(data, id, body) {
    const box = boxOf(data, id);
    if (!files.has(body.original_key) || !files.has(body.thumb_key)) fail(400, "Файл ещё не загружен");
    const at = now();
    const old = { photo: box.photo, thumb: box.thumb };
    if (body.keep_description) {
      // A turned photo takes the place of the old one, in the history too.
      box.history.forEach((entry) => ["before", "after"].forEach((side) => {
        if (old.photo && entry[`photo_${side}`] === old.photo) Object.assign(entry, { [`photo_${side}`]: body.original_key, [`thumb_${side}`]: body.thumb_key });
      }));
    } else {
      box.history.unshift(entryOf(at, site.email, "", "", "", {
        field: "photo", photo_before: old.photo, thumb_before: old.thumb, photo_after: body.original_key, thumb_after: body.thumb_key,
      }));
      if (box.hidden_text) box.history.unshift(entryOf(at, site.email, box.hidden_text, "", "", { field: "hidden_text" }));
      box.hidden_text = "";
    }
    Object.assign(box, { photo: body.original_key, thumb: body.thumb_key, updated_at: at, updated_by: site.email, version: box.version + 1 });
    await cleanUp(box);
    return { ...detail(box), recognition_pending: false };
  }

  function history(box) {
    return {
      items: box.history.slice(0, 100).map(({ photo_before, thumb_before, photo_after, thumb_after, ...entry }) => ({
        ...entry,
        ...(entry.field === "photo" ? {
          before_photo_url: photoUrl(photo_before), before_thumb_url: photoUrl(thumb_before || photo_before),
          after_photo_url: photoUrl(photo_after), after_thumb_url: photoUrl(thumb_after || photo_after),
        } : {}),
      })),
    };
  }

  // Settings ----------------------------------------------------------------------------

  const users = () => [
    { email: site.email, status: "CONFIRMED", enabled: true, admin: true, mfa: false, self: true, days: 300 },
    { email: "anna@example.com", status: "CONFIRMED", enabled: true, admin: false, mfa: true, self: false, days: 210 },
    { email: "ben@example.com", status: "FORCE_CHANGE_PASSWORD", enabled: true, admin: false, mfa: false, self: false, days: 2 },
    { email: "former@example.com", status: "CONFIRMED", enabled: false, admin: false, mfa: false, self: false, days: 400 },
  ].map(({ days, ...user }) => ({ ...user, created: new Date(Date.now() - days * 86400000).toISOString() }));

  function recognitionLog(everyone) {
    const row = (hours, user, box, status, message, detailText, ms, chars) => ({
      at: new Date(Date.now() - hours * 3600000).toISOString(), user, number: box, status, message: message ? word(message) : "",
      detail: detailText, model: "grok-4.7", duration_ms: ms, chars,
    });
    const own = [
      row(26, site.email, "2", "ok", "", "", 4820, 171),
      row(27, site.email, "2", "error", "Внутренняя ошибка", "HTTP 503: made-up example of the demo", 30100, 0),
      row(50, site.email, "1", "ok", "", "", 5130, 190),
    ];
    return { items: everyone ? [row(3, "anna@example.com", "3", "ok", "", "", 3990, 112), ...own] : own };
  }

  const PROMPT = "List what is in the photo, for searching a storage inventory. Write in English, briefly: objects, materials, colours, quantities and readable labels. No introduction and no markdown.";

  // Routes ------------------------------------------------------------------------------

  async function handle({ method, path, parts, query, body }, data) {
    const [first, id, third, fourth] = parts;
    const route = `${method} ${first}${id === undefined ? "" : "/:id"}${third ? `/${third}` : ""}${fourth ? "/:entry" : ""}`;
    switch (`${method} ${path}`) {
      case "GET /me":
        return { email: site.email, admin: true };
      case "GET /version":
        return {
          version: site.version, repository: site.repository, url: `https://github.com/${site.repository}/releases`,
          latest: site.version, newer: [], checked_at: now(), error: null,
        };
      case "GET /settings":
        return {
          recognition: true, grok_key_set: true, grok_key_hint: "DEMO", grok_model: "grok-4.7", grok_prompt: "", default_prompt: PROMPT,
          rerun: { status: "done", lang: "en", total: 5, done: 5, started_at: new Date(Date.now() - 86400000).toISOString() },
        };
      case "GET /settings/recognition-log":
        return recognitionLog(false);
      case "GET /admin/recognition-log":
        return recognitionLog(true);
      case "GET /admin/users":
        return { items: users() };
      case "GET /boxes":
        return list(data, query);
      case "POST /boxes":
        return [201, create(data, body)];
      case "GET /trash":
        return {
          items: Object.values(data.trash).sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
            .map((box) => ({ ...card(box), deleted_at: box.deleted_at, deleted_by: box.deleted_by })),
          urls_expire_at: expiry(),
        };
      case "GET /drafts":
        return { items: Object.values(data.drafts) };
      case "PUT /drafts/new":
        return draft(data, "", body);
      case "DELETE /drafts/new":
        delete data.drafts[""];
        return { deleted: true };
      // A photo on its way to S3.
      case "POST /upload":
        await files.put(body.get("key"), body.get("file"));
        return {};
      default:
    }
    // The key of Grok, recognition and the users: to look at, not to change.
    if (first === "settings" || first === "recognition" || first === "admin") refuse();
    if (first === "drafts" && id === "boxes" && parts.length === 3) {
      if (method === "PUT") return draft(data, number(third), body);
      if (method === "DELETE") {
        delete data.drafts[number(third)];
        return { deleted: true };
      }
    }
    switch (route) {
      case "GET boxes/:id":
        return detail(boxOf(data, id));
      case "PATCH boxes/:id":
        return update(data, id, body);
      case "DELETE boxes/:id": {
        const box = boxOf(data, id);
        data.trash[box.number] = Object.assign(box, { deleted_at: now(), deleted_by: site.email });
        delete data.boxes[box.number];
        delete data.drafts[box.number];
        return { deleted: true, trash: true };
      }
      case "GET boxes/:id/history":
        return history(boxOf(data, id));
      case "DELETE boxes/:id/history/:entry": {
        const box = boxOf(data, id);
        if (!box.history.some((entry) => entry.id === fourth)) fail(404, "Такой записи в истории нет");
        box.history = box.history.filter((entry) => entry.id !== fourth);
        await cleanUp(box);
        return { deleted: fourth };
      }
      case "POST boxes/:id/photo":
        return presign(data, id, body);
      case "POST boxes/:id/photo/:entry":
        return completePhoto(data, id, body);
      case "POST trash/:id/restore": {
        const { deleted_at, deleted_by, ...box } = trashOf(data, id);
        if (data.boxes[id]) fail(409, "Коробка с таким номером уже есть");
        data.boxes[id] = Object.assign(box, { updated_at: now(), updated_by: site.email, version: box.version + 1 });
        delete data.trash[id];
        return detail(box);
      }
      case "DELETE trash/:id": {
        const box = trashOf(data, id);
        delete data.trash[id];
        await cleanUp({ number: box.number, photo: "", thumb: "", history: [] });
        return { deleted: true };
      }
      default:
        return fail(404, "Не найдено");
    }
  }

  serve({ seed, handle });
})();
