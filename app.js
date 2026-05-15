const settingsKey = "api-image-tester-settings-v1";
const recordsKey = "api-image-tester-records-v1";

const sizeMap = {
  "1:1": "1024x1024",
  "3:4": "1024x1536",
  "4:3": "1536x1024",
  "16:9": "1792x1024",
  "9:16": "1024x1792",
};

const defaults = {
  baseUrl: "https://yunwu.ai/v1",
  endpoint: "/images/generations",
  model: "gpt-image-2-all",
  apiKey: "",
  authMode: "bearer",
  prompt: "",
  ratio: "1:1",
  quality: "standard",
  count: "1",
  seed: "",
  requestMode: "auto",
  timeout: "180000",
};

const conclusionOptions = ["待复测", "通过", "部分通过", "不通过"];

const state = {
  files: [],
  lastRequest: null,
  lastResponse: null,
  lastImages: [],
  records: [],
  running: false,
};

const $ = (selector) => document.querySelector(selector);

const nodes = {
  form: $("#testerForm"),
  baseUrl: $("#baseUrl"),
  endpoint: $("#endpoint"),
  model: $("#model"),
  apiKey: $("#apiKey"),
  authMode: $("#authMode"),
  prompt: $("#prompt"),
  ratio: $("#ratio"),
  quality: $("#quality"),
  count: $("#count"),
  seed: $("#seed"),
  requestMode: $("#requestMode"),
  timeout: $("#timeout"),
  promptCount: $("#promptCount"),
  autosaveState: $("#autosaveState"),
  toggleKey: $("#toggleKey"),
  clearKey: $("#clearKey"),
  images: $("#images"),
  dropZone: $("#dropZone"),
  thumbGrid: $("#thumbGrid"),
  runButton: $("#runButton"),
  resetForm: $("#resetForm"),
  copyRequest: $("#copyRequest"),
  statusText: $("#statusText"),
  statusDetail: $("#statusDetail"),
  durationText: $("#durationText"),
  inputType: $("#inputType"),
  imageCount: $("#imageCount"),
  imageOutput: $("#imageOutput"),
  jsonView: $("#jsonView"),
  errorBox: $("#errorBox"),
  toggleJson: $("#toggleJson"),
  copyResponse: $("#copyResponse"),
  downloadAll: $("#downloadAll"),
  recordBody: $("#recordBody"),
  exportRecords: $("#exportRecords"),
  clearRecords: $("#clearRecords"),
  previewDialog: $("#previewDialog"),
  previewImage: $("#previewImage"),
  previewMeta: $("#previewMeta"),
  closePreview: $("#closePreview"),
};

function init() {
  hydrateSettings();
  hydrateRecords();
  bindEvents();
  renderAll();
  renderIcons();
}

function renderIcons() {
  if (window.lucide) {
    window.lucide.createIcons({ attrs: { "stroke-width": 2.4 } });
  }
}

function hydrateSettings() {
  const saved = readJson(settingsKey, {});
  if (!saved.model || /^(dall-e|gpt-image-2)$/i.test(saved.model)) {
    saved.model = defaults.model;
  }
  const settings = { ...defaults, ...saved };
  Object.keys(defaults).forEach((key) => {
    if (nodes[key]) nodes[key].value = settings[key] ?? defaults[key];
  });
}

function hydrateRecords() {
  state.records = readJson(recordsKey, []);
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function bindEvents() {
  nodes.form.addEventListener("submit", (event) => {
    event.preventDefault();
    runRequest();
  });

  nodes.toggleKey.addEventListener("click", toggleKey);
  nodes.clearKey.addEventListener("click", () => {
    nodes.apiKey.value = "";
    saveSettings();
  });

  nodes.images.addEventListener("change", (event) => addFiles(event.target.files));

  ["dragenter", "dragover"].forEach((type) => {
    nodes.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      nodes.dropZone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((type) => {
    nodes.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      nodes.dropZone.classList.remove("dragover");
    });
  });

  nodes.dropZone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));
  nodes.resetForm.addEventListener("click", resetForm);
  nodes.copyRequest.addEventListener("click", copyCurrentRequest);
  nodes.copyResponse.addEventListener("click", copyResponse);
  nodes.toggleJson.addEventListener("click", toggleJson);
  nodes.downloadAll.addEventListener("click", downloadAll);
  nodes.exportRecords.addEventListener("click", exportRecords);
  nodes.clearRecords.addEventListener("click", clearRecords);
  nodes.closePreview.addEventListener("click", () => nodes.previewDialog.close());
  nodes.previewMeta.addEventListener("click", (event) => {
    const button = event.target.closest("[data-preview-input]");
    if (!button) return;
    nodes.previewImage.src = button.dataset.previewInput;
  });

  Object.keys(defaults).forEach((key) => {
    if (!nodes[key]) return;
    nodes[key].addEventListener("input", () => {
      saveSettings();
      renderPromptCount();
      renderInputType();
    });
    nodes[key].addEventListener("change", () => {
      saveSettings();
      renderInputType();
    });
  });
}

function toggleKey() {
  const showing = nodes.apiKey.type === "text";
  nodes.apiKey.type = showing ? "password" : "text";
  nodes.toggleKey.innerHTML = showing ? '<i data-lucide="eye"></i>' : '<i data-lucide="eye-off"></i>';
  renderIcons();
}

function saveSettings() {
  const values = getFormValues();
  localStorage.setItem(settingsKey, JSON.stringify(values));
  nodes.autosaveState.textContent = "已自动保存";
}

function getFormValues() {
  return Object.keys(defaults).reduce((acc, key) => {
    acc[key] = nodes[key]?.value ?? defaults[key];
    return acc;
  }, {});
}

async function addFiles(fileList) {
  const incoming = Array.from(fileList || []);
  const accepted = [];

  for (const file of incoming) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showError("当前仅支持 jpg、png、webp 格式。");
      continue;
    }
    if (file.size > 5 * 1024 * 1024) {
      showError(`图片 ${file.name} 大小超过 5MB，请重新上传。`);
      continue;
    }
    if (state.files.length + accepted.length >= 5) {
      showError("文档最多支持 5 张图片。");
      break;
    }
    accepted.push(await readImageFile(file));
  }

  state.files.push(...accepted);
  nodes.images.value = "";
  renderThumbs();
  renderInputType();
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const image = new Image();
      image.onload = () => {
        resolve({
          id: createId(),
          file,
          name: file.name,
          size: file.size,
          type: file.type,
          width: image.naturalWidth,
          height: image.naturalHeight,
          dataUrl,
          base64: String(dataUrl).split(",")[1] || "",
        });
      };
      image.onerror = () => reject(new Error("图片解析失败"));
      image.src = dataUrl;
    };
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
}

function renderAll() {
  renderPromptCount();
  renderThumbs();
  renderInputType();
  renderRecords();
  renderJson();
  renderImages();
}

function renderPromptCount() {
  nodes.promptCount.textContent = `${nodes.prompt.value.length}`;
}

function renderInputType() {
  const imageTotal = state.files.length;
  nodes.inputType.textContent = imageTotal === 0 ? "文生图" : imageTotal === 1 ? "单图输入" : "多图参考";
  nodes.imageCount.textContent = `${imageTotal} 张参考图`;
}

function renderThumbs() {
  nodes.thumbGrid.innerHTML = "";
  state.files.forEach((item) => {
    const card = document.createElement("article");
    card.className = "thumb";
    card.innerHTML = `
      <img src="${item.dataUrl}" alt="${escapeHtml(item.name)}" />
      <button type="button" aria-label="删除图片"><i data-lucide="x"></i></button>
      <div>
        <strong>${escapeHtml(item.name)}</strong><br />
        ${item.width}x${item.height} · ${formatBytes(item.size)}
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => {
      state.files = state.files.filter((file) => file.id !== item.id);
      renderThumbs();
      renderInputType();
    });
    nodes.thumbGrid.appendChild(card);
  });
  renderIcons();
}

function getInputImageSnapshots() {
  return state.files
    .map((item) => ({
      src: item.dataUrl,
      name: item.name,
      width: item.width,
      height: item.height,
      size: item.size,
    }))
    .slice(0, 5);
}

function resetForm() {
  const keep = {
    apiKey: nodes.apiKey.value,
    authMode: nodes.authMode.value,
    baseUrl: nodes.baseUrl.value,
    endpoint: nodes.endpoint.value,
    model: nodes.model.value,
  };
  const resetValues = { ...defaults, ...keep, prompt: "", seed: "" };
  Object.keys(resetValues).forEach((key) => {
    if (nodes[key]) nodes[key].value = resetValues[key];
  });
  state.files = [];
  state.lastRequest = null;
  state.lastResponse = null;
  state.lastImages = [];
  hideError();
  setStatus("未开始", "等待发起请求", "idle");
  nodes.durationText.textContent = "--";
  saveSettings();
  renderAll();
}

async function runRequest() {
  if (state.running) return;
  const validation = validateForm();
  if (validation) {
    showError(validation);
    return;
  }

  hideError();
  setRunning(true);
  setStatus("请求中", "接口正在处理，请稍等", "running");
  nodes.durationText.textContent = "计时中";
  state.lastImages = [];
  renderImages();

  const startedAt = performance.now();
  const values = getFormValues();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), Number(values.timeout));

  try {
    const request = buildRequest(values);
    state.lastRequest = request.preview;
    const inputImages = getInputImageSnapshots();

    const response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: request.body,
      signal: controller.signal,
    });

    const raw = await response.text();
    const parsed = parseResponse(raw);
    const duration = Math.round(performance.now() - startedAt);
    const responsePayload = parsed ?? raw;

    state.lastResponse = responsePayload;
    state.lastImages = extractImages(responsePayload);

    if (!response.ok) {
      const message = extractError(responsePayload) || `HTTP ${response.status} ${response.statusText}`;
      throw new ApiError(message, response.status, responsePayload);
    }

    setStatus("成功", state.lastImages.length ? `提取到 ${state.lastImages.length} 张图片` : "请求成功，但未提取到图片", "success");
    nodes.durationText.textContent = formatDuration(duration);
    renderJson(responsePayload);
    renderImages();
    addRecord(values, "成功", duration, "", state.lastImages, inputImages);
  } catch (error) {
    const duration = Math.round(performance.now() - startedAt);
    const message = error.name === "AbortError" ? "请求超时，请检查接口状态或稍后重试。" : error.message || "接口调用失败，请查看错误信息。";
    state.lastResponse = error.payload ?? { error: message };
    state.lastImages = [];
    setStatus(error.name === "AbortError" ? "超时" : "失败", message, "error");
    nodes.durationText.textContent = formatDuration(duration);
    showError(message);
    renderJson(state.lastResponse);
    renderImages();
    addRecord(values, error.name === "AbortError" ? "超时" : "失败", duration, message, [], inputImages);
  } finally {
    window.clearTimeout(timeoutId);
    setRunning(false);
  }
}

function validateForm() {
  if (!nodes.apiKey.value.trim()) return "请先输入 API Key。";
  if (!nodes.baseUrl.value.trim()) return "请先输入 API 请求地址。";
  if (!nodes.model.value.trim()) return "请先输入模型名称。";
  if (!nodes.prompt.value.trim()) return "请先输入测试 Prompt。";
  return "";
}

function buildRequest(values) {
  const url = buildUrl(values.baseUrl, values.endpoint);
  const mode = values.requestMode === "auto" ? "json" : values.requestMode;
  const imageInputs = state.files.map((item) => item.dataUrl);
  const basePayload = {
    model: values.model.trim(),
    prompt: values.prompt.trim(),
    size: sizeMap[values.ratio] || values.ratio,
    n: clampNumber(values.count, 1, 4),
  };

  if (!isYunwuImage2All(values)) {
    basePayload.quality = values.quality;
    if (values.seed.trim()) basePayload.seed = values.seed.trim();
  }

  const headers = buildAuthHeaders(values.apiKey, values.authMode);

  if (mode === "multipart") {
    const formData = new FormData();
    Object.entries(basePayload).forEach(([key, value]) => formData.append(key, String(value)));
    state.files.forEach((item) => formData.append("image", item.file, item.name));
    return {
      url,
      headers,
      body: formData,
      preview: {
        url,
        method: "POST",
        mode,
        headers: maskHeaders(headers),
        body: {
          ...basePayload,
          image: state.files.map((item) => `${item.name} (${formatBytes(item.size)})`),
        },
      },
    };
  }

  const body = {
    ...basePayload,
    ...(imageInputs.length ? { image: imageInputs } : {}),
  };

  return {
    url,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    preview: {
      url,
      method: "POST",
      mode,
      headers: maskHeaders({ ...headers, "Content-Type": "application/json" }),
      body,
    },
  };
}

function buildUrl(baseUrl, endpoint) {
  const cleanEndpoint = endpoint.trim();
  if (/^https?:\/\//i.test(cleanEndpoint)) return cleanEndpoint;
  return `${baseUrl.trim().replace(/\/+$/, "")}/${cleanEndpoint.replace(/^\/+/, "")}`;
}

function isYunwuImage2All(values) {
  return values.model.trim() === "gpt-image-2-all" && /\/images\/generations\/?$/i.test(values.endpoint.trim());
}

function buildAuthHeaders(apiKey, authMode) {
  const normalized = normalizeApiKey(apiKey);
  if (authMode === "x-api-key") return { "X-API-Key": normalized };
  if (authMode === "raw-authorization") return { Authorization: apiKey.trim() };
  return { Authorization: `Bearer ${normalized}` };
}

function normalizeApiKey(apiKey) {
  return apiKey.trim().replace(/^Bearer\s+/i, "").trim();
}

function parseResponse(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function extractImages(payload) {
  const found = [];
  const seen = new Set();

  const visit = (value, path = "") => {
    if (value == null) return;
    if (typeof value === "string") {
      const image = normalizeImageValue(value, path);
      if (image && !seen.has(image.src)) {
        seen.add(image.src);
        found.push(image);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (typeof value === "object") {
      Object.entries(value).forEach(([key, child]) => visit(child, path ? `${path}.${key}` : key));
    }
  };

  visit(payload);
  return found;
}

function normalizeImageValue(value, path) {
  const trimmed = value.trim();
  if (trimmed.startsWith("data:image/")) {
    return { src: trimmed, label: path || "data:image" };
  }
  if (/^https?:\/\/.+\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i.test(trimmed) || /^https?:\/\/.+(image|img|file|cdn|oss|cos|s3)/i.test(trimmed)) {
    return { src: trimmed, label: path || "url" };
  }
  if (/(^|\.)(b64_json|base64|image_base64|data)$/i.test(path) && looksLikeBase64Image(trimmed)) {
    return { src: `data:image/png;base64,${trimmed}`, label: path };
  }
  return null;
}

function looksLikeBase64Image(value) {
  return value.length > 160 && /^[A-Za-z0-9+/=\s]+$/.test(value);
}

function extractError(payload) {
  if (!payload) return "";
  const message = typeof payload === "string" ? payload.slice(0, 500) : payload.error?.message || payload.message || payload.msg || payload.error || "";
  return prettifyErrorMessage(String(message || ""));
}

function prettifyErrorMessage(message) {
  if (!message) return "";
  if (/无可用渠道|distributor|dall-e/i.test(message)) {
    return `当前模型没有可用渠道。请确认模型填写为文档里的 gpt-image-2-all，不要使用 dall-e 或 gpt-image-2。原始错误：${message}`;
  }
  return message;
}

function renderImages() {
  nodes.imageOutput.innerHTML = "";
  if (!state.lastImages.length) {
    nodes.imageOutput.innerHTML = `
      <div class="empty-state">
        <i data-lucide="image-plus"></i>
        <strong>还没有输出图片</strong>
        <span>运行成功后会在这里展示 URL 或 Base64 图片。</span>
      </div>
    `;
    renderIcons();
    return;
  }

  state.lastImages.forEach((image, index) => {
    const card = document.createElement("article");
    card.className = "image-card";
    card.innerHTML = `
      <img src="${image.src}" alt="生成结果 ${index + 1}" />
      <footer>
        <small title="${escapeHtml(image.label)}">${escapeHtml(image.label)}</small>
        <div class="inline-actions">
          <button type="button" data-action="copy"><i data-lucide="copy"></i></button>
          <button type="button" data-action="download"><i data-lucide="download"></i></button>
        </div>
      </footer>
    `;
    card.querySelector("img").addEventListener("click", () =>
      openPreview(image.src, {
        prompt: nodes.prompt.value,
        inputImages: getInputImageSnapshots(),
        model: nodes.model.value,
        ratio: nodes.ratio.value,
        count: nodes.count.value,
        duration: nodes.durationText.textContent,
        status: nodes.statusText.textContent,
      }),
    );
    card.querySelector('[data-action="copy"]').addEventListener("click", () => copyText(image.src, "图片地址已复制"));
    card.querySelector('[data-action="download"]').addEventListener("click", () => downloadImage(image.src, `api-image-${index + 1}.png`));
    nodes.imageOutput.appendChild(card);
  });
  renderIcons();
}

function openPreview(src, context = {}) {
  nodes.previewImage.src = src;
  renderPreviewMeta(context);
  nodes.previewDialog.showModal();
}

function renderPreviewMeta(context) {
  const inputImages = Array.isArray(context.inputImages) ? context.inputImages : [];
  nodes.previewMeta.innerHTML = `
    <div>
      <p class="eyebrow">Context</p>
      <h2>生成来源</h2>
    </div>
    <section>
      <span>Prompt</span>
      <p>${escapeHtml(context.prompt || "暂无记录")}</p>
    </section>
    <section>
      <span>参考图</span>
      ${renderPreviewInputImages(inputImages)}
    </section>
    <section>
      <span>参数</span>
      <p>${escapeHtml([context.model, context.ratio, context.count ? `${context.count} 张` : "", context.duration, context.status].filter(Boolean).join(" · ") || "--")}</p>
    </section>
  `;
}

function renderPreviewInputImages(images) {
  if (!images.length) return '<p class="muted-text">无参考图</p>';
  return `
    <div class="preview-inputs">
      ${images
        .map(
          (image) => `
            <button type="button" data-preview-input="${escapeHtml(image.src)}" title="${escapeHtml(image.name || "参考图")}">
              <img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.name || "参考图")}" />
            </button>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderJson(payload = state.lastResponse) {
  nodes.jsonView.textContent = JSON.stringify(payload ?? {}, null, 2);
}

function toggleJson() {
  nodes.jsonView.classList.toggle("collapsed");
  nodes.toggleJson.innerHTML = nodes.jsonView.classList.contains("collapsed")
    ? '<i data-lucide="chevrons-up-down"></i>展开'
    : '<i data-lucide="chevrons-up-down"></i>折叠';
  renderIcons();
}

function setStatus(title, detail, type) {
  nodes.statusText.textContent = title;
  nodes.statusDetail.textContent = detail;
  nodes.statusText.dataset.status = type;
}

function setRunning(running) {
  state.running = running;
  nodes.runButton.disabled = running;
  nodes.runButton.innerHTML = running ? '<i data-lucide="loader"></i>请求中' : '<i data-lucide="play"></i>运行测试';
  renderIcons();
}

function showError(message) {
  nodes.errorBox.hidden = false;
  nodes.errorBox.textContent = message;
}

function hideError() {
  nodes.errorBox.hidden = true;
  nodes.errorBox.textContent = "";
}

function addRecord(values, status, duration, error, images = [], inputImages = []) {
  const record = {
    id: createId(),
    time: new Date().toLocaleString("zh-CN", { hour12: false }),
    baseUrl: values.baseUrl,
    model: values.model,
    inputType: nodes.inputType.textContent,
    prompt: values.prompt,
    imageCount: state.files.length,
    inputImages: inputImages.map((image) => ({
      src: image.src,
      name: image.name,
      width: image.width,
      height: image.height,
      size: image.size,
    })),
    images: images.map((image) => ({ src: image.src, label: image.label })).slice(0, 8),
    ratio: values.ratio,
    quality: values.quality,
    count: values.count,
    status,
    duration,
    error,
    actual: "",
    conclusion: status === "成功" ? "待复测" : "不通过",
  };
  state.records = [record, ...state.records].slice(0, 30);
  persistRecords();
  renderRecords();
}

function renderRecords() {
  nodes.recordBody.innerHTML = "";
  if (!state.records.length) {
    nodes.recordBody.innerHTML = '<tr><td colspan="11">暂无记录。运行一次测试后会自动保存到本地。</td></tr>';
    return;
  }

  state.records.forEach((record) => {
    const row = document.createElement("tr");
    const recordImages = Array.isArray(record.images) ? record.images : [];
    const inputImages = Array.isArray(record.inputImages) ? record.inputImages : [];
    row.innerHTML = `
      <td>${escapeHtml(record.time)}</td>
      <td>
        <strong>${escapeHtml(record.model)}</strong><br />
        <small>${escapeHtml(record.baseUrl)}</small>
      </td>
      <td>${escapeHtml(record.inputType)}<br /><small>${record.imageCount} 张图</small></td>
      <td>${escapeHtml(record.ratio)} · ${escapeHtml(record.quality)} · ${escapeHtml(String(record.count))} 张</td>
      <td>${renderStatusPill(record.status)}</td>
      <td>${formatDuration(record.duration)}</td>
      <td><div class="record-prompt" title="${escapeHtml(record.prompt || "")}">${escapeHtml(record.prompt || "--")}</div></td>
      <td>${renderRecordInputThumbs(inputImages)}</td>
      <td>${renderRecordThumbs(recordImages)}</td>
      <td><textarea data-field="actual" aria-label="实际结果">${escapeHtml(record.actual || "")}</textarea></td>
      <td>
        <select data-field="conclusion" aria-label="测试结论">
          ${conclusionOptions.map((item) => `<option ${item === record.conclusion ? "selected" : ""}>${item}</option>`).join("")}
        </select>
      </td>
    `;

    row.querySelectorAll("[data-field]").forEach((control) => {
      control.addEventListener("change", () => {
        record[control.dataset.field] = control.value;
        persistRecords();
      });
      control.addEventListener("input", () => {
        record[control.dataset.field] = control.value;
        persistRecords();
      });
    });

    row.querySelectorAll("[data-record-image]").forEach((button) => {
      button.addEventListener("click", () => openPreview(button.dataset.recordImage, createRecordPreviewContext(record)));
    });
    row.querySelectorAll("[data-input-image]").forEach((button) => {
      button.addEventListener("click", () => openPreview(button.dataset.inputImage, createRecordPreviewContext(record)));
    });

    nodes.recordBody.appendChild(row);
  });
}

function renderRecordInputThumbs(images) {
  if (!images.length) return '<span class="record-empty">--</span>';
  return `
    <div class="record-thumbs">
      ${images
        .map(
          (image, index) => `
            <button type="button" data-input-image="${escapeHtml(image.src)}" aria-label="查看第 ${index + 1} 张上传图">
              <img src="${escapeHtml(image.src)}" alt="上传图 ${index + 1}" />
            </button>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderRecordThumbs(images) {
  if (!images.length) return '<span class="record-empty">--</span>';
  return `
    <div class="record-thumbs">
      ${images
        .map(
          (image, index) => `
            <button type="button" data-record-image="${escapeHtml(image.src)}" aria-label="查看第 ${index + 1} 张结果图">
              <img src="${escapeHtml(image.src)}" alt="测试记录结果 ${index + 1}" />
            </button>
          `,
        )
        .join("")}
    </div>
  `;
}

function createRecordPreviewContext(record) {
  return {
    prompt: record.prompt,
    inputImages: Array.isArray(record.inputImages) ? record.inputImages : [],
    model: record.model,
    ratio: record.ratio,
    count: record.count,
    duration: formatDuration(record.duration),
    status: record.status,
  };
}

function renderStatusPill(status) {
  const type = status === "成功" ? "success" : status === "请求中" ? "running" : status === "未开始" ? "idle" : "error";
  return `<span class="status-pill status-${type}">${escapeHtml(status)}</span>`;
}

function persistRecords() {
  localStorage.setItem(recordsKey, JSON.stringify(state.records));
}

function copyCurrentRequest() {
  if (!state.lastRequest) {
    const values = getFormValues();
    state.lastRequest = buildRequest(values).preview;
  }
  copyText(JSON.stringify(state.lastRequest, null, 2), "请求体已复制");
}

function copyResponse() {
  copyText(JSON.stringify(state.lastResponse ?? {}, null, 2), "返回 JSON 已复制");
}

async function copyText(text, successText) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      fallbackCopy(text);
    }
    nodes.autosaveState.textContent = successText;
  } catch {
    try {
      fallbackCopy(text);
      nodes.autosaveState.textContent = successText;
    } catch {
      nodes.autosaveState.textContent = "复制失败，请检查浏览器权限";
    }
  }
}

function fallbackCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function downloadAll() {
  state.lastImages.forEach((image, index) => downloadImage(image.src, `api-image-${index + 1}.png`));
}

function downloadImage(src, filename) {
  const link = document.createElement("a");
  link.href = src;
  link.download = filename;
  link.rel = "noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function exportRecords() {
  const blob = new Blob([JSON.stringify(state.records, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  downloadImage(url, `api-test-records-${Date.now()}.json`);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clearRecords() {
  if (!confirm("确认清空所有本地测试记录？")) return;
  state.records = [];
  persistRecords();
  renderRecords();
}

function maskHeaders(headers) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key,
      ["authorization", "x-api-key"].includes(key.toLowerCase()) ? maskSecretHeader(value) : value,
    ]),
  );
}

function maskSecretHeader(value) {
  return String(value).replace(/(Bearer\s+)?(.+)/i, (_, prefix = "", secret = "") => `${prefix || ""}${secret ? "****" : ""}`);
}

function clampNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function formatDuration(ms) {
  if (!Number.isFinite(Number(ms))) return "--";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function createId() {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

init();
