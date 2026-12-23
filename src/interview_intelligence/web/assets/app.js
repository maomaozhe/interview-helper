"use strict";

const $ = (id) => document.getElementById(id);
const pickFilters = window.InterviewWorkspace.pickFilters;
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const labels = {UNSEEN:"未复习", WEAK:"薄弱", REVIEWED:"已复习", MASTERED:"已掌握", KNOWLEDGE:"知识", PRINCIPLE:"原理", SCENARIO:"场景", SYSTEM_DESIGN:"系统设计", PROJECT:"项目", ALGORITHM:"算法", AI:"AI", HR:"HR", OTHER:"其他", INCLUDED:"已生效", PENDING:"尚未生效", EXCLUDED:"已排除", NEEDS_REVIEW:"待核验", QUEUED:"排队中", RUNNING:"导入中", SUCCEEDED:"已完成", FAILED:"失败", PARTIAL_FAILURE:"部分失败", IRRELEVANT:"检索偏题", TAG:"标签问题", DEDUP:"归并问题", SOURCE:"来源问题", HYBRID:"混合检索", BM25:"关键词检索", DENSE:"语义检索", HYBRID_RERANK:"混合检索 + 重排", CORE:"核心", COMMON:"常见", LONG_TAIL:"长尾"};
const state = {workspaceEpoch:0, page:"library", taxonomy:{}, topicLabels:{}, documents:[], selected:new Set(), feedback:[], detail:null, diagnostic:null, feedbackContext:null, searchSequence:0, detailSequence:0, sourceSequence:0, rows:[], chatBusy:false, chatContinuation:null, ingestBusy:false, libraryConversation:null, chatConversation:null, listRequest:null, nextCursor:null};
state.usageRows=[];
let usageSequence=0,usageOffset=0,usageSnapshot=null;
let workspaceInitialized=false,libraryInitialized=false;
labels.CHANGED = "内容已修改";
labels.EXTRACT = "抽取问题"; labels.DEDUP = "核对与归并问题"; labels.PUBLISH = "发布数据"; labels.INDEX_SYNC = "同步检索索引";
Object.assign(labels,{SQL:"数据库查询",CODE:"代码实现",ENGINEERING:"工程实现",MIXED:"混合任务"});
Object.assign(labels,{VERBAL:"口头回答",EXPLANATION:"解释原理",DESIGN:"设计方案",NONE:"非编码任务",UNKNOWN:"未知",VERIFIED:"已人工核验"});
let toastTimer;
let healthSnapshot = null;

function toast(message) { $("toast").textContent = message; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").hidden = true, 4000); }
function notice(id, message="", type="") { const node = $(id); node.textContent = message; node.className = `notice ${type}`; node.hidden = !message; }
function empty(title, text="") { return `<div class="empty"><span class="empty-mark">◇</span><strong>${escapeHTML(title)}</strong>${escapeHTML(text)}</div>`; }
function loading(text="正在读取…") { return `<div class="loading">${escapeHTML(text)}</div>`; }
function pretty(value) { return JSON.stringify(value, null, 2); }
function timestamp(value) { if (!value) return "—"; const date = new Date(/[Z+]|\d-\d\d:\d\d$/.test(value.slice(10)) ? value : `${value}Z`); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", {hour12:false}); }
function safeLink(value) { try { const url = new URL(value); return ["http:","https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } }

function renderHealth(incoming) {
  const h = window.InterviewWorkspace.selectHealthSnapshot(healthSnapshot, incoming);
  healthSnapshot = h;
  $("connection-dot").className = h.database === "ready" ? "ready" : "error";
  $("connection-text").textContent = h.database !== "ready" ? "连接暂时不可用" : h.index === "ready" ? "服务已连接 · 索引就绪" : "服务已连接 · 索引同步中";
  $("footer-revision").textContent = `语料 v${h.current_revision} · 索引 v${h.indexed_revision}`;
  $("ingest-health").innerHTML = `<h3>服务与数据状态</h3><div class="health-item">数据库<b>${h.database==="ready" ? "已连接" : "不可用"}</b></div><div class="health-item">检索索引<b>${h.index==="ready" ? "已就绪" : "等待同步"}</b></div><div class="health-item">模型接口<b>${h.model==="configured" ? "已配置" : "尚未配置"}</b></div><div class="health-item">数据版本<b>语料 v${h.current_revision} / 索引 v${h.indexed_revision}</b></div>`;
}

async function api(path, {method="GET", params={}, body, signal}={}) {
  const epoch=state.workspaceEpoch;
  const assertCurrent=()=>{if(epoch!==state.workspaceEpoch)throw new DOMException("账号状态已变化，已忽略之前的响应。","AbortError");};
  const url = new URL(path.replace(/^\/+/, ""), document.baseURI);
  for (const [key,value] of Object.entries(params)) {
    for(const item of Array.isArray(value) ? value : [value]) {
      if(item !== null && item !== undefined && item !== "")url.searchParams.append(key,item);
    }
  }
  const started = performance.now();
  let response;
  try { response = await fetch(url, {method, headers:body ? {"Content-Type":"application/json"} : {}, body:body ? JSON.stringify(body) : undefined, signal}); }
  catch(error) { assertCurrent(); if (error.name === "AbortError") throw error; throw new Error("无法连接本机服务，请检查服务状态后重试。"); }
  assertCurrent();
  let payload;
  try { payload = await response.json(); } catch(error) { assertCurrent(); if(error.name==="AbortError")throw error; throw new Error("服务返回了无法读取的响应，请刷新后重试。"); }
  assertCurrent();
  if (!response.ok) {
    const messages = {MODEL_PROVIDER_TIMEOUT:"模型返回较慢，本次请求超时，请稍后重试。", MODEL_PROVIDER_UNAVAILABLE:"模型接口暂时不可用，请稍后重试。", STREAM_INCOMPLETE:"模型响应中断，未使用不完整的结果，请重试。", MODEL_OUTPUT_TRUNCATED:"模型响应未完整返回，请重试。", INDEX_NOT_READY:"题库与索引正在同步，请稍后重试。统计浏览仍可使用。", SOURCE_SNAPSHOT_MISSING:"这份来源快照暂时不可用。", SNAPSHOT_CHANGED:"语料正在更新，请重新查询。", MODEL_CONFIGURATION_INCOMPLETE:"模型尚未配置完整，暂时不能开始导入。", VALIDATION_ERROR:"提交内容不符合要求，请检查输入和筛选条件。"};
    const code = payload.error?.code;
    const tenantMessage = window.InterviewTenant?.handleApiError(payload, response.status);
    const error = new Error(`${tenantMessage || messages[code] || payload.error?.message || "操作失败"}${payload.request_id ? `（请求编号 ${payload.request_id}）` : ""}`);
    error.payload = payload; throw error;
  }
  if ((method === "POST" && (/^api\/conversations\/[^/]+\/messages$/.test(path) || path === "api/agent/chat" || path === "api/query")) || path === "api/search") {
    window.InterviewTenant?.refreshModel(false).catch(()=>{});
  }
  payload.elapsed_ms = Math.round(performance.now() - started); return payload;
}

function filters() { return pickFilters({topic_l1:$("filter-topic").value, topic_l2:$("filter-subtopic").value, company:$("filter-company").value, round:$("filter-round").value, question_type:$("filter-type").value,coding_focus:$("filter-coding").value,response_form:$("filter-response").value,annotation_status:$("filter-annotation").value}); }
function reflectFilters(scope){
  $("filter-topic").value=scope.topic_l1 || "";subtopicOptions();
  for(const [id,key] of Object.entries({"filter-topic":"topic_l1",...filterControls}))$(id).value=scope[key] || "";
}
function invalidateLibraryContinuation(conversationId){
  if(conversationId && state.chatConversation?.id===conversationId){state.chatContinuation=null;syncContinuationActions();}
}
async function listWithContext(request, signal, cursor) {
  const body={list_request:request,request_id:crypto.randomUUID(),conversation_id:state.libraryConversation?.id || null,
    expected_version:cursor ? state.libraryConversation?.version ?? null : null};
  invalidateLibraryContinuation(body.conversation_id);
  // A changed explicit SQL scope replaces the previous scope. Use the latest
  // host version so an aborted filter request cannot leave the client stale.
  for(let attempt=0;attempt<3;attempt++) {
    try{return await api("api/questions/list",{method:"POST",body,signal});}
    catch(error){
      if(error.payload?.error?.code!=="QUERY_IN_PROGRESS" || attempt===2 || signal.aborted) throw error;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
}

async function agentQuery(body,signal,kind,onStage=()=>{}) {
  const started=performance.now();
  const key=kind==="library" ? "libraryConversation" : "chatConversation";
  if(kind==="library")invalidateLibraryContinuation(body.conversation_id);
  if(!body.conversation_id) {
    const created=await api("api/conversations",{method:"POST",signal});
    body.conversation_id=created.data.conversation_id;
    body.expected_version=created.data.version;
    state[key]={id:body.conversation_id,version:body.expected_version};
  }
  sessionStorage.setItem(key,JSON.stringify(state[key]));
  sessionStorage.setItem(`${kind}Pending`,JSON.stringify(body));
  $(kind==="library" ? "query-retry" : "chat-retry").hidden=false;
  let accepted;
  try{accepted=await api(`api/conversations/${encodeURIComponent(body.conversation_id)}/messages`,{method:"POST",body,signal});}
  catch(error){
    if(["SYSTEM_TRIAL_EXHAUSTED","TENANT_AUTH_REQUIRED","TENANT_MODEL_CONFIGURATION_INCOMPLETE","MODEL_CONFIGURATION_INCOMPLETE","SYSTEM_MODEL_NOT_CONFIGURED"].includes(error.payload?.error?.code)){
      sessionStorage.removeItem(`${kind}Pending`);$(kind==="library" ? "query-retry" : "chat-retry").hidden=true;
    }
    if(error.name==="AbortError"){
      // Acceptance may have committed before the browser received its response.
      try{const receipt=await api(`api/query/receipts/${encodeURIComponent(body.request_id)}`);
        await api(`api/runs/${encodeURIComponent(receipt.data.run_id)}/cancel`,{method:"POST"});}catch{}
    }
    throw error;
  }
  const runId=accepted.data.run_id;
  const cancel=()=>api(`api/runs/${encodeURIComponent(runId)}/cancel`,{method:"POST"}).catch(()=>{});
  let snapshot;
  try{snapshot=(await api(`api/runs/${encodeURIComponent(runId)}`,{signal})).data;}
  catch(error){if(signal?.aborted)cancel();throw error;}
  if(signal?.aborted){cancel();throw new DOMException("查询已取消","AbortError");}
  const result=await window.InterviewQueryStream.watchQueryRun({
    url:new URL(`api/runs/${encodeURIComponent(runId)}/events`,document.baseURI),snapshot,signal,cancel,
    readRun:async after=>(await api(`api/runs/${encodeURIComponent(runId)}`,{params:{after},signal})).data,
    onEvent:onStage});
  state[key]={id:result.conversation_id,version:result.conversation_version};
  sessionStorage.setItem(key,JSON.stringify(state[key]));
  sessionStorage.removeItem(`${kind}Pending`);
  $(kind==="library" ? "query-retry" : "chat-retry").hidden=true;
  const elapsed_ms=Math.round(performance.now()-started);
  if(kind==="chat")return {data:result,meta:result.facts.meta,elapsed_ms};
  return {data:result.facts.data || [],meta:{...result.facts.meta,answer:result.answer,
    run_id:result.run_id || runId,
    conversation_id:result.conversation_id,conversation_version:result.conversation_version,
    planning:result.planning,tool_trace:result.tool_trace},warnings:result.warnings || [],elapsed_ms};
}

const preferenceOptions={
  design_domain:[["AGENT","Agent 应用设计"],["BUSINESS_SYSTEM","业务系统设计"],["PRODUCTION_TROUBLESHOOTING","线上排障场景"],["ALL","全部方向"]],
  coding_focus:[["ENGINEERING","工程代码实现"],["ALGORITHM","算法题"],["MIXED","混合任务"]],
  language:[["JAVA","Java"],["PYTHON","Python"],["CPP","C++"],["GO","Go"],["JAVASCRIPT","JavaScript"],["TYPESCRIPT","TypeScript"]],
  job_family:[["BACKEND","后端"],["AI_APPLICATION","AI 应用"],["ALGORITHM","算法"],["OTHER","其他"]],
  pipeline:[["HYBRID","混合检索"],["BM25","关键词检索"],["DENSE","语义检索"],["HYBRID_RERANK","混合检索 + 重排"]],
  page_size:[[20,"20 条"],[40,"40 条"],[50,"50 条"],[100,"100 条"]]
};
let savedPreferences=[];
function preferenceChoices(){
  const key=$("preference-key").value;
  $("preference-value").innerHTML=preferenceOptions[key].map(([value,label])=>`<option value="${value}">${label}</option>`).join("");
  const saved=savedPreferences.find(p=>p.key===key);
  if(saved)$("preference-value").value=String(saved.value);
}
async function loadPreferences(){
  try {
    const response=await api("api/preferences");savedPreferences=response.data.filter(p=>!p.key.startsWith("query_correction:"));
    $("preferences-list").innerHTML=savedPreferences.length ? savedPreferences.map(p=>{
      const label=preferenceOptions[p.key]?.find(([value])=>String(value)===String(p.value))?.[1] || p.value;
      return `<article class="question-row"><div><strong>${escapeHTML(label)}</strong><p class="muted">${escapeHTML(p.source_message)}${p.active ? "" : " · 已过期"}</p></div><button type="button" class="text-button" data-delete-preference="${escapeHTML(p.key)}" data-version="${p.version}">删除</button></article>`;
    }).join("") : empty("尚未保存长期偏好","选择默认值后，点击保存。");
    preferenceChoices();
    await loadQueryMemory();
  } catch(error){notice("preferences-notice",error.message,"error");}
}
function topicOptions() {
  $("filter-topic").innerHTML = '<option value="">全部主题</option>' + Object.keys(state.taxonomy).map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join("");
  $("usage-topic").innerHTML=$("filter-topic").innerHTML;
  subtopicOptions();
}
function subtopicOptions() { $("filter-subtopic").innerHTML = '<option value="">全部细分主题</option>' + Object.keys(state.taxonomy[$("filter-topic").value] || {}).map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join(""); }

async function refreshWorkspace() {
  try {
    const [overview,health] = await Promise.all([api("api/workspace"),api("api/health")]);
    const data = overview.data, count = data.counts;
    $("count-documents").textContent = count.included_documents.toLocaleString();
    $("count-documents-caption").textContent = `本地 ${count.local_documents} 篇 · ${count.pending_documents} 篇待导入或更新`;
    $("count-questions").textContent = count.canonical_questions.toLocaleString();
    $("count-occurrences").textContent = count.occurrences.toLocaleString();
    $("count-occurrences-caption").textContent = `来自 ${count.interviews} 场真实面试`;
    const company = $("filter-company").value;
    $("filter-company").innerHTML = '<option value="">全部公司</option>' + data.companies.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join("");
    $("filter-company").value = company;
    const usageCompany=$("usage-company").value;
    $("usage-company").innerHTML=$("filter-company").innerHTML;
    $("usage-company").value=usageCompany;
    renderHealth(health.data);
    notice("global-message");
  } catch(error) { $("connection-dot").className = "error"; $("connection-text").textContent = "连接暂时不可用"; notice("global-message",error.message,"error"); }
}

async function refreshWorkspaceForResult(meta) {
  if (window.InterviewWorkspace.shouldRefreshWorkspace(healthSnapshot, meta))
    await refreshWorkspace();
}

function semanticReviewHTML(row) {
  const pendingCount=row.pending_occurrence_count || 0;
  const badge=row.semantic_verification ? `<span class="pill ${row.semantic_verification === "PENDING" ? "orange" : "green"}">${row.semantic_verification === "PENDING" ? "待核验工程设计归属" : "已确认工程设计"}</span>${pendingCount ? `<span class="pill orange">另有 ${escapeHTML(pendingCount)} 次提问待核验</span>` : ""}` : "";
  const evidence=pendingCount ? `<details class="match-evidence"><summary>待核验原问与原因</summary>${(row.pending_sources || []).map(source=>`<blockquote>${escapeHTML(source.raw_question || source.matched_question || "原问暂不可用")}</blockquote><p>${escapeHTML(source.reason || source.verification_reason || "核验未完成")}</p>`).join("")}</details>` : "";
  return {badge,evidence};
}

function relevanceScopeHTML(row) {
  const status=row.relevance_scope_status || row.retrieval?.relevance_scope_status;
  if(!["CONFIRMED","PENDING"].includes(status))return {badge:"",evidence:""};
  const pending=status==="PENDING",reason=row.relevance_scope_reason || row.retrieval?.relevance_scope_reason;
  return {badge:`<span class="pill ${pending ? "orange" : "green"}">${pending ? "业务范围待核验" : "已确认业务范围"}</span>`,
    evidence:pending ? `<p class="notice scope-verification-reason">${escapeHTML(typeof reason==="string" && reason ? reason : "当前证据不足以确认是否符合本次业务应用范围，题目暂时保留待核验。")}</p>` : ""};
}

function scopeWorksetProgress(meta) {
  const value=meta.candidate_workset_progress,
    counts=["candidate_total","processed","unprocessed","confirmed","pending","excluded","visible","batch_size","last_batch_count"];
  if(!value || value.version!=="candidate_workset_progress_v1" ||
    !counts.every(key=>Number.isSafeInteger(value[key]) && value[key]>=0) ||
    typeof value.processing_complete!=="boolean" || typeof value.next_requires_processing!=="boolean" ||
    value.processed+value.unprocessed!==value.candidate_total ||
    value.confirmed+value.pending+value.excluded!==value.processed || value.confirmed+value.pending!==value.visible ||
    value.batch_size<1 || value.batch_size>50 || value.last_batch_count>value.batch_size ||
    value.processing_complete!==(value.unprocessed===0) || value.next_requires_processing && value.processing_complete)return null;
  return value;
}

function scopeWorksetEmptyHTML(meta) {
  const progress=scopeWorksetProgress(meta);
  if(!progress || progress.processing_complete)return "";
  return `<p class="notice workset-progress">本批没有新增可展示的题目，还有 ${escapeHTML(progress.unprocessed)} 道候选未核验。${meta.pagination?.next_cursor ? "可继续核验当前范围并翻页。" : "可重新检索，继续查看当前范围。"}</p>`;
}

function scopeNextLabel(meta) {
  return scopeWorksetProgress(meta)?.next_requires_processing ? "继续核验并翻页 →" : "下一页 →";
}

function scopeCandidateSummary(meta) {
  const progress=scopeWorksetProgress(meta);
  if(progress)return `工程候选范围 ${progress.candidate_total} 道 · 已处理 ${progress.processed} 道：业务范围已确认 ${progress.confirmed} 道 · 待核验 ${progress.pending} 道 · 已排除 ${progress.excluded} 道 · ${progress.processing_complete ? "候选已处理完" : `还有 ${progress.unprocessed} 道未处理`}`;
  const counts=meta.scope_candidate_counts;
  if(!counts || ![counts.confirmed,counts.pending,counts.visible].every(value=>Number.isInteger(value) && value>=0))return "";
  const limit=Number.isInteger(meta.candidate_pool_limit) ? `；候选池上限 ${meta.candidate_pool_limit} 道` : "";
  return `当前候选 ${counts.visible} 道：业务范围已确认 ${counts.confirmed} 道 · 待核验 ${counts.pending} 道${limit}`;
}

function sourceIssuesHTML(issues) {
  if(!issues?.length)return "";
  return `<div class="detail-section"><h3>来源待核验</h3><p class="muted">以下原问仍保留，来源位置异常，暂不能作为已核验引用。</p>${issues.map(issue=>`<div class="source-card"><blockquote>${escapeHTML(issue.raw_question || "原问暂不可用")}</blockquote><p class="notice">${escapeHTML(issue.reason || "来源位置需要重新核验")}</p></div>`).join("")}</div>`;
}

function rowHTML(row,index) {
  const id = escapeHTML(row.canonical_question_id || "");
  const topic = state.topicLabels[row.topic_id];
  const taskLabel = row.coding_focus && row.coding_focus !== "NONE" ? labels[row.coding_focus] || row.coding_focus : labels[row.question_type] || row.question_type;
  const matched=row.retrieval?.relevance_evidence;
  const evidence=matched ? `<details class="match-evidence"><summary>匹配到的原文</summary>${[...new Set([matched.object,matched.focus].filter(Boolean))].map(quote=>`<blockquote>${escapeHTML(quote)}</blockquote>`).join("")}</details>` : "";
  const review=semanticReviewHTML(row);
  const scopeReview=relevanceScopeHTML(row);
  const meta = [row.importance_band ? `<span class="pill ${row.importance_band === "CORE" ? "green" : ""}">${escapeHTML(labels[row.importance_band])}</span>` : "", topic ? `<span class="pill">${escapeHTML(topic)}</span>` : "", taskLabel ? `<span class="pill">${escapeHTML(taskLabel)}</span>` : "", row.response_form ? `<span class="pill">${escapeHTML(row.response_form === "SQL" ? "SQL 实现" : labels[row.response_form] || row.response_form)}</span>` : "", row.user_status ? `<span class="pill ${row.user_status === "WEAK" ? "orange" : ""}">${escapeHTML(labels[row.user_status])}</span>` : "", row.interview_count != null ? `${row.interview_count} 场面试` : "", row.variants?.length ? `${row.variants.length} 种原始问法` : ""].filter(Boolean).join("");
  return `<article class="question-row"><span class="question-number">${String(index+1).padStart(2,"0")}</span><div class="question-main"><button class="question-title" data-detail="${id}">${escapeHTML(row.canonical_text || row.key || "题目")}</button><div class="question-meta">${review.badge}${scopeReview.badge}${meta || '<span>点开详情，查看标签与原文</span>'}</div>${evidence}${review.evidence}${scopeReview.evidence}${row.candidate_count!=null ? usageRowHTML(row) : ""}</div><div class="frequency"><strong>${escapeHTML(row.frequency_basis==="engineering_qualified_occurrences" ? (row.occurrence_count ?? "—") : (row.confirmed_occurrence_count ?? row.occurrence_count ?? "—"))}</strong><small>${row.frequency_basis==="engineering_qualified_occurrences" ? "工程范围提问" : row.semantic_verification ? "已确认提问" : "真实提问"}</small></div><div class="row-actions"><button class="button secondary small" data-detail="${id}">${row.candidate_count!=null ? "查看 / 复习 ↗" : "查看详情 ↗"}</button><button class="icon-button" data-issue="${id}" aria-label="记录这道题的问题" title="记录问题">⚑</button></div></article>`;
}

function usageFilters(){return pickFilters({topic_l1:$("usage-topic").value,company:$("usage-company").value});}
function usageOrigin(row){return {query:"",context:{view:"usage",filters:usageFilters(),usage:row,meta:usageSnapshot}};}
function usageRowHTML(row){
  const hint={NO_CANDIDATE_OBSERVED:"未观察到候选召回",CANDIDATE_NOT_RETURNED:"进入候选但未返回",RETURNED_UNREVIEWED:"返回过，尚未复习",IN_USE:"已有使用记录"}[row.usage_hint];
  return `<div class="usage-counts">${[["candidate_count","候选"],["accepted_count","核验通过"],["returned_count","检索返回"],["listed_count","题库浏览"],["review_count","复习"]].map(([key,label])=>`<span>${label}<b>${escapeHTML(row[key])}</b></span>`).join("")}</div><div class="usage-history">${escapeHTML(hint)} · 最近返回 ${escapeHTML(timestamp(row.last_returned_at))} · 最近复习 ${escapeHTML(timestamp(row.last_reviewed_at))}</div>`;
}
function detailUsageHTML(usage,review){
  if(!usage)return "";
  return `<h3>我的使用状态</h3><div class="usage-detail-counts">${[[usage.candidate_count,"进入候选"],[usage.accepted_count,"核验通过"],[usage.returned_count,"检索返回"],[usage.listed_count,"题库浏览"],[review.review_count || 0,"实际复习"]].map(([value,label])=>`<span><b>${escapeHTML(value)}</b>${label}</span>`).join("")}</div><p class="usage-history">使用统计从 ${escapeHTML(timestamp(usage.tracking_started_at))} 开始。最近返回 ${escapeHTML(timestamp(usage.last_returned_at))}；最近复习 ${escapeHTML(timestamp(review.last_reviewed_at))}。检索返回不自动算作复习。</p>`;
}
async function loadUsage(offset=0){
  const sequence=++usageSequence;
  usageOffset=offset;
  $("usage-results").innerHTML=loading("正在读取使用与复习状态…");
  $("usage-prev").hidden=true;$("usage-next").hidden=true;notice("usage-notice");
  try{
    const response=await api("api/questions/usage",{params:{...usageFilters(),usage_state:$("usage-state").value,
      usage_days:$("usage-days").value,usage_sort:$("usage-sort").value,review_after_days:$("usage-review-days").value,offset,limit:20}});
    if(sequence!==usageSequence)return;
    state.usageRows=response.data;usageSnapshot=response.meta;
    const meta=response.meta,summary=meta.summary,observed=meta.observation,pagination=meta.pagination;
    for(const [id,key] of Object.entries({"usage-candidate-total":"candidate_questions","usage-unreturned-total":"not_returned_questions","usage-unreviewed-total":"returned_unreviewed","usage-due-total":"review_due_questions"}))$(id).textContent=summary[key].toLocaleString();
    $("usage-candidate-caption").textContent=`当前范围共 ${summary.active_questions.toLocaleString()} 道有效题`;
    $("usage-window").textContent=`统计启用：${timestamp(meta.tracking_started_at)}。当前统计期 ${timestamp(meta.window_start)} 至 ${timestamp(meta.window_end)}；个人检索 ${observed.search_runs} 次，完整候选观测 ${observed.complete_candidate_runs} 次。复习状态采用全部历史记录。`;
    $("usage-caption").textContent=`匹配 ${pagination.total.toLocaleString()} 道 · ${pagination.total ? offset+1 : 0}–${offset+response.data.length} · ${meta.index_ready ? "索引已同步" : "索引待同步"}`;
    $("usage-results").innerHTML=response.data.length ? response.data.map((row,index)=>rowHTML(row,offset+index)).join("") : empty("这个范围没有匹配的题目","放宽主题或使用状态，查看其他题目。");
    $("usage-prev").hidden=offset===0;$("usage-next").hidden=pagination.next_offset==null;
    if(response.warnings?.length>1)notice("usage-notice",response.warnings.slice(1).join(" "),"info");
  }catch(error){if(sequence===usageSequence){$("usage-results").innerHTML=empty("使用统计暂时不可用",error.message);$("usage-caption").textContent="读取失败，可刷新重试";}}
}
$("usage-form").addEventListener("submit",event=>{event.preventDefault();loadUsage();});
$("usage-form").addEventListener("change",()=>loadUsage());
$("usage-refresh").addEventListener("click",()=>loadUsage(usageOffset));
$("usage-prev").addEventListener("click",()=>loadUsage(Math.max(0,usageOffset-20)));
$("usage-next").addEventListener("click",()=>loadUsage(usageSnapshot?.pagination?.next_offset || 0));
function resultRow(row,index){
  if(row.canonical_question_id)return rowHTML(row,index);
  const review=semanticReviewHTML(row);
  return `<article class="question-row"><span class="question-number">${index+1}</span><div class="question-main"><strong>${escapeHTML(state.topicLabels[row.key] || row.key)}</strong><p class="muted">统计分组</p><div class="question-meta">${review.badge}</div>${review.evidence}</div><div class="frequency"><strong>${escapeHTML(row.frequency_basis==="engineering_qualified_occurrences" ? (row.occurrence_count ?? 0) : (row.confirmed_occurrence_count ?? row.occurrence_count ?? 0))}</strong><small>${row.frequency_basis==="engineering_qualified_occurrences" ? "工程范围提问" : row.semantic_verification ? "已确认提问" : "真实提问"}</small></div></article>`;
}

let searchController,chatController,libraryProgress;
let annotationQueue=null;
async function loadAnnotations(cursor=null){
  $("annotations-list").innerHTML=loading("正在读取待核验分类…");
  try{
    const response=await api("api/task-annotations",{params:{cursor,limit:20}});annotationQueue=response.data;
    const choices=(values,current)=>values.map(v=>`<option value="${v}" ${v===current ? "selected" : ""}>${escapeHTML(labels[v] || v)}</option>`).join("");
    $("annotations-list").innerHTML=annotationQueue.items.length ? annotationQueue.items.map(item=>`<article class="card"><h3>${escapeHTML(item.raw_question)}</h3><p class="muted">${escapeHTML(item.source_path)} · ${escapeHTML(labels[item.classification_status] || item.classification_status)}</p><button class="text-button" data-annotation-source="${escapeHTML(item.occurrence_id)}">查看引用原文 ↗</button><form data-annotation-id="${escapeHTML(item.occurrence_id)}"><label>作答方式<select name="response_form">${choices(["CODE","SQL","VERBAL","EXPLANATION","DESIGN","OTHER","UNKNOWN"],item.draft?.response_form || item.response_form)}</select></label><label>任务焦点<select name="coding_focus">${choices(["ENGINEERING","ALGORITHM","MIXED","NONE","UNKNOWN"],item.draft?.coding_focus || item.coding_focus)}</select></label><label>判断依据<textarea name="reason" rows="2" required maxlength="1000">${escapeHTML(item.draft?.reason || "")}</textarea></label><button class="button secondary" type="submit">保存核验草稿</button><label><input type="checkbox" data-publish-id="${escapeHTML(item.occurrence_id)}" ${item.draft ? "" : "disabled"}>发布此草稿</label></form></article>`).join("") : empty("当前没有待核验分类");
    $("annotations-next").hidden=!annotationQueue.next_cursor;$("annotations-publish").disabled=true;
  }catch(error){$("annotations-list").innerHTML=empty("待核验分类暂时不可用",error.message);}
}
$("annotations-list").addEventListener("submit",async event=>{
  event.preventDefault();const form=event.target,id=form.dataset.annotationId;if(!id)return;
  const data=new FormData(form),button=form.querySelector("button[type=submit]");button.disabled=true;
  try{await api(`api/task-annotations/${encodeURIComponent(id)}`,{method:"PATCH",body:{
    response_form:data.get("response_form"),coding_focus:data.get("coding_focus"),reason:data.get("reason"),
    expected_annotation_revision:annotationQueue.annotation_revision}});
    form.querySelector("input[type=checkbox]").disabled=false;notice("annotations-notice","草稿已保存，发布后查询才使用新标签。","info");
  }catch(error){notice("annotations-notice",error.message,"error");}finally{button.disabled=false;}
});
$("annotations-list").addEventListener("click",event=>{
  const button=event.target.closest("[data-annotation-source]");if(!button)return;
  const item=annotationQueue.items.find(x=>x.occurrence_id===button.dataset.annotationSource),span=item.source_spans?.[0] || {};
  showSource({revision_id:item.source_revision_id,start_line:span.start_line || 1,end_line:span.end_line || 1});
});
$("annotations-list").addEventListener("change",()=>{$("annotations-publish").disabled=!document.querySelector("[data-publish-id]:checked");});
$("annotations-refresh").addEventListener("click",()=>loadAnnotations());
$("annotations-next").addEventListener("click",()=>loadAnnotations(annotationQueue.next_cursor));
$("annotations-publish").addEventListener("click",async()=>{
  const occurrence_ids=Array.from(document.querySelectorAll("[data-publish-id]:checked"),node=>node.dataset.publishId);
  $("annotations-publish").disabled=true;
  try{const response=await api("api/task-annotations/publish",{method:"POST",body:{occurrence_ids,
    expected_annotation_revision:annotationQueue.annotation_revision}});
    notice("annotations-notice",`已发布 ${response.data.published} 条核验分类。`,"info");await loadAnnotations();
  }catch(error){notice("annotations-notice",error.message,"error");$("annotations-publish").disabled=false;}
});
function semanticLibraryRequest({isCandidatePage,cursor,structured,query,filters,pageSize,pipeline,origin,changedField=null,routerEnabled=true}) {
  if(!isCandidatePage || !(cursor || structured && query))return null;
  if(!routerEnabled)throw new Error("当前候选分页需要查询服务，请恢复查询服务后重试。");
  if(!state.libraryConversation?.id || !Number.isInteger(state.libraryConversation.version))
    throw new Error("当前候选页的会话身份缺失，请重新检索。");
  if(cursor)return {message:"下一页",request_id:crypto.randomUUID(),
    conversation_id:state.libraryConversation.id,expected_version:state.libraryConversation.version};
  if(!origin)throw new Error("当前候选页的查询身份缺失，请重新检索。");
  // Omitted filters inherit the original query scope. An emptied control must
  // carry an explicit clear, just as it does on the SQL list path.
  const explicitFilters={...filters};
  if(changedField)explicitFilters[changedField]=filters?.[changedField] ?? null;
  if(changedField==="topic_l1")explicitFilters.topic_l2=null;
  const sort={frequency:"按频次排序",importance:"按重要性排序",gap:"按薄弱排序"}[$("browse-sort").value];
  return {message:["重新检索",sort].filter(Boolean).join("，"),filters:explicitFilters,page_size:pageSize,pipeline,
    request_id:crypto.randomUUID(),conversation_id:state.libraryConversation.id,
    expected_version:state.libraryConversation.version,requery_of_run_id:origin};
}

async function search(cursor=null, structured=false, changedField=null,retryBody=null,restored=null) {
  libraryInitialized=true;
  if(window.InterviewTenant && !window.InterviewTenant.requireAccount())return;
  const sequence = ++state.searchSequence;
  libraryProgress?.finish("superseded");
  searchController?.abort(); searchController = new AbortController();
  const query = $("query").value.trim(), params = filters(), limit = Number($("result-limit").value), pipeline = $("search-pipeline").value;
  const candidatePage=state.libraryCandidatePage,originRunId=state.diagnostic?.meta?.run_id;
  const agentRun=!restored && query && !cursor && !(structured && state.listRequest) && healthSnapshot?.query_router_enabled;
  const progressHost=$("library-progress");progressHost.replaceChildren();progressHost.hidden=!agentRun;
  let progress=null,progressReply=null,outcome="failed";
  if(agentRun){progressReply=document.createElement("div");progressHost.append(progressReply);progress=startQueryProgress(progressReply,{follow:false,signal:searchController.signal});}
  libraryProgress=progress;
  $("search-button").disabled = true; $("results").innerHTML = agentRun ? "" : loading(query ? "正在检索题目…" : "正在读取高频题目…");
  $("query-cancel").hidden=false;
  $("results-title").textContent = query ? "检索结果" : "高频题目"; $("results-caption").textContent = "正在查询…";
  $("search-diagnostics").hidden = true; $("results-next").hidden = true; state.diagnostic = null; state.rows = []; notice("results-notice");
  try {
    let response;
    if(restored){
      response={data:restored.facts.data || [],meta:{...restored.facts.meta,planning:restored.planning,run_id:restored.run_id,
        answer:restored.answer,conversation_id:restored.conversation_id,conversation_version:restored.conversation_version},
        warnings:restored.warnings || [],elapsed_ms:null};
      state.listRequest=window.InterviewWorkspace.listRequestFor(response);
    } else if(candidatePage && (cursor || structured && query)) {
      const body=semanticLibraryRequest({isCandidatePage:candidatePage,cursor,structured,query,
        filters:params,pageSize:limit,pipeline,origin:originRunId,changedField,routerEnabled:Boolean(healthSnapshot?.query_router_enabled)});
      response=await agentQuery(body,searchController.signal,"library",phase=>progress?.update(phase));
      if(sequence!==state.searchSequence)return;
      state.listRequest=null;
    } else if(cursor || (!query) || (structured && state.listRequest)) {
      const changed = changedField ? {[changedField]:params[changedField] ?? null} : {};
      if(changedField === "topic_l1") changed.topic_l2 = null;
      const review=$("filter-review").value;
      const statuses=review==="UNMASTERED" ? ["UNSEEN","WEAK","REVIEWED"] : review ? [review] : [];
      const request = cursor ? {...state.listRequest,cursor} : {...(query ? state.listRequest : {}),...params,...changed,sort:$("browse-sort").value,page_size:limit,cursor:null,review_statuses:statuses,review_order:$("review-order").value};
      response = healthSnapshot?.query_router_enabled
        ? await listWithContext(request,searchController.signal,cursor)
        : await api("api/questions/list",{params:request,signal:searchController.signal});
      if (sequence !== state.searchSequence) return;
      state.listRequest = {...request,cursor:null};
    } else if(query && healthSnapshot?.query_router_enabled) {
      response = await agentQuery(retryBody || {message:query,filters:params,page_size:limit,pipeline,request_id:crypto.randomUUID(),conversation_id:state.libraryConversation?.id || null,expected_version:state.libraryConversation?.version ?? null},searchController.signal,"library",phase=>{
        if(sequence!==state.searchSequence)return;
        progress?.update(phase);
        const step=window.InterviewWorkspace.queryStage(phase);
        if(step)$("results-caption").textContent=step.label;
      });
      if (sequence !== state.searchSequence) return;
      state.libraryConversation = {id:response.meta.conversation_id,version:response.meta.conversation_version};
      state.listRequest=window.InterviewWorkspace.listRequestFor(response);
    } else {
      response = await api("api/questions/search",{params:{...params,query,pipeline,top_k:Math.min(50,limit)},signal:searchController.signal});
      if (sequence !== state.searchSequence) return;
      state.listRequest=null;
    }
    if (sequence !== state.searchSequence) return;
    await progress?.complete(response.meta.answer);
    if (sequence !== state.searchSequence) return;
    if(response.meta.conversation_id) state.libraryConversation={id:response.meta.conversation_id,version:response.meta.conversation_version};
    if(state.libraryConversation)sessionStorage.setItem("libraryConversation",JSON.stringify(state.libraryConversation));
    state.libraryCandidatePage=response.meta.pagination?.kind==="semantic_candidates";
    state.nextCursor=response.meta.pagination?.next_cursor || null;
    $("results-next").hidden=!state.nextCursor;$("results-next").textContent=scopeNextLabel(response.meta);
    if(response.meta.pagination?.page_size) {
      const size=String(response.meta.pagination.page_size), selector=$("result-limit");
      if(!Array.from(selector.options).some(option=>option.value===size)) selector.add(new Option(`${size} 条`,size));
      selector.value=size;
    }
    if(response.meta.sort) $("browse-sort").value=response.meta.sort;
    const statuses=response.meta.review_statuses || [];
    $("filter-review").value=statuses.length===3 && !statuses.includes("MASTERED") ? "UNMASTERED" : statuses.length===1 ? statuses[0] : "";
    $("review-order").value=response.meta.review_order || "BEFORE_TOP_N";
    state.rows = response.data;
    state.diagnostic = {query,filters:pickFilters(response.meta.applied_filters || params),mode:query ? "search" : "browse",meta:response.meta,warnings:response.warnings,elapsed_ms:response.elapsed_ms,results:response.data.map(row => ({canonical_question_id:row.canonical_question_id,canonical_text:row.canonical_text,occurrence_count:row.occurrence_count,retrieval:row.retrieval}))};
    const clarification=window.InterviewWorkspace.clarificationFor({facts:{meta:response.meta},planning:response.meta.planning});
    const answerAction=response.meta.planning?.spec?.action,
      directAnswer=["COUNT","ANSWER"].includes(answerAction),
      answerIntro=directAnswer ? `<div class="library-answer">${answerIntroHTML({answer:response.meta.answer,intent:answerAction,meta:response.meta})}</div>` : "";
    $("results").innerHTML = directAnswer ? answerIntro+(answerAction==="ANSWER" ? response.data.map(resultRow).join("") : "") : response.meta.route==="CLARIFY" ? `<div class="library-clarification">${clarificationHTML(clarification)}</div>` : response.data.length ? response.data.map(resultRow).join("") : scopeWorksetEmptyHTML(response.meta) || empty("没有找到符合条件的题目", query ? "可以补充你的具体场景，或调整范围后重新检索。" : "当前筛选范围没有真实提问。可以放宽条件，或导入面经。");
    $("results").querySelectorAll("[data-clarification]").forEach(button=>button.addEventListener("click",()=>{$("query").value=button.dataset.clarification;search();}));
    const total = response.meta.sample_counts?.occurrences, pagination=response.meta.pagination;
    $("results-title").textContent=answerAction==="COUNT" ? "题库数量" : answerAction==="ANSWER" ? "参考回答" : response.meta.route==="CLARIFY" ? "需要补充查询条件" : response.meta.group_by && response.meta.group_by!=="question" ? "统计结果" : response.meta.route==="SQL" ? "题目列表" : "检索结果";
    const unit=response.meta.group_by && response.meta.group_by!=="question" ? "组" : "道题";
    const timing=restored ? "已恢复上次结果" : `${response.elapsed_ms} ms`;
    $("results-caption").textContent = pagination?.kind==="semantic_candidates" ? `${response.data.length} ${unit} · ${scopeCandidateSummary(response.meta)} · ${timing}` : pagination ? `${response.data.length} ${unit} · 范围 ${pagination.total} ${unit}${pagination.result_total!==pagination.total ? ` · 本集合 ${pagination.result_total} ${unit}` : ""}${pagination.top_n ? ` · 前 ${pagination.top_n} ${unit}` : ""} · ${labels.SQL} · ${timing}` : `${response.data.length} 条结果 · ${labels[response.meta.executed_pipeline || pipeline]} · ${timing}`;
    if(response.meta.route==="CLARIFY") $("results-caption").textContent=restored ? "选择一个方向，继续上次查询" : "选择一个方向继续，也可以补充具体场景";
    if(directAnswer)$("results-caption").textContent=timing;
    if (response.warnings?.length) notice("results-notice",`本次执行有提示：${response.warnings.join("；")}`);
    $("diagnostics-content").textContent = pretty(state.diagnostic); $("search-diagnostics").hidden = false;
    outcome="completed";
    if(progress){
      progressReply.innerHTML=`<div class="assistant-summary"><span class="assistant-avatar">面</span><p>${response.meta.route==="CLARIFY" ? "已明确可选方向" : "本次查询已完成"}</p></div>`;
      progress.finish(outcome);
    }
    if(clarification && !restored && state.page==="library")$("results").scrollIntoView({block:"nearest"});
    await refreshWorkspaceForResult(response.meta);
    if (sequence !== state.searchSequence) return;
    const ids = response.data.map(row=>row.canonical_question_id).filter(Boolean);
    if (ids.length) {
      try { const reviews = await api("api/review/state", {params:{canonical_question_ids:ids.join(",")},signal:searchController.signal});
        if (sequence !== state.searchSequence) return;
        state.rows = state.rows.map(row=>({...row,user_status:reviews.data.states[row.canonical_question_id]?.status}));
        $("results").innerHTML = answerIntro+state.rows.map(resultRow).join("");
      } catch(error) { if(error.name !== "AbortError" && sequence === state.searchSequence) notice("results-notice",`题目已加载，复习状态暂时不可用：${error.message}`); }
    }
  } catch(error) {
    if(sequence===state.searchSequence){
      $("results-caption").textContent="";
      progressHost.hidden=true;
      const draft=progress?.text;
      $("results").innerHTML=(draft ? `<div class="library-answer">${answerIntroHTML({answer:draft})}</div>` : "")+empty(error.name==="AbortError" ? "本次查询已停止" : "查询暂时没有完成",error.name==="AbortError" ? "可以修改需求后再次搜索。" : error.message)+
        (error.partial ? `<p>以下为已完成步骤的结果，可恢复本次查询继续处理。</p>${(error.partial.facts?.data || []).map(resultRow).join("")}` : "");
      if(error.name!=="AbortError"){notice("results-notice",error.message,"error");state.diagnostic={query,filters:params,pipeline,error:error.payload || error.message};$("diagnostics-content").textContent=pretty(state.diagnostic);$("search-diagnostics").hidden=false;}
    }
  }
  finally { progress?.finish(outcome);if(sequence === state.searchSequence) {$("search-button").disabled=false;$("query-cancel").hidden=true;} }
}

async function showDetail(id, scope=state.diagnostic?.filters || filters(), origin=null) {
  if (!id) return;
  scope = pickFilters(scope);
  const sequence = ++state.detailSequence; state.detail=null;
  $("detail-content").innerHTML=loading("正在读取题目与来源…"); if(!$("detail-dialog").open) $("detail-dialog").showModal();
  try {
    const [detail,review]=await Promise.all([api(`api/questions/${encodeURIComponent(id)}`,{params:scope}),api("api/review/state",{params:{canonical_question_ids:id}})]);
    if(sequence!==state.detailSequence) return;
    if(detail.data.redirect_to_id) { await showDetail(detail.data.redirect_to_id,scope,origin); return; }
    const reviewState=review.data.states[id] || {};
    state.detail={...detail.data,filters:{...scope},meta:detail.meta,review_version:reviewState.version || 0,
      origin:origin || window.InterviewWorkspace.feedbackOrigin(state.diagnostic?.query || "",
        {meta:{...(state.diagnostic?.meta || {}),applied_filters:scope}},"library")};
    const data=detail.data, current=review.data.states[id]?.status || "UNSEEN";
    const sourceHTML=(data.sources || []).map((source,index)=>{ const link=safeLink(source.source_url); return `<div class="source-card"><blockquote>${escapeHTML(source.quote)}</blockquote><div class="source-actions"><span>第 ${source.start_line}–${source.end_line} 行</span><button class="text-button" data-source-index="${index}">查看完整原文 ↗</button>${link ? `<a href="${escapeHTML(link)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a>` : ""}</div></div>`; }).join("");
    const relations=(data.observed_followups || []).map(item=>`<li><button class="text-button" data-detail="${escapeHTML(item.canonical_question_id)}">${escapeHTML(item.canonical_text)}</button> · ${item.supporting_interview_count} 场面试有原文证据</li>`).join("");
    $("detail-content").innerHTML=`<h2 class="detail-title">${escapeHTML(data.canonical_text)}</h2><div class="question-meta"><span class="pill green">${escapeHTML(state.topicLabels[data.topic_id] || data.topic_id)}</span><span class="pill">${escapeHTML(labels[scope.coding_focus || data.question_type] || scope.coding_focus || data.question_type)}</span><span class="pill">${escapeHTML(labels[current])}</span></div><div class="detail-stats"><div><b>${data.occurrence_count}</b>真实提问</div><div><b>${data.interview_count}</b>面试场次</div><div><b>${data.source_document_count}</b>来源面经</div></div><div class="detail-section"><h3>原始问法 <span class="muted">${data.variants.length} 种</span></h3><ul class="variant-list">${data.variants.map(item=>`<li>${escapeHTML(item)}</li>`).join("") || "当前范围没有问法"}</ul></div><div class="detail-section"><h3>来源证据</h3>${sourceHTML || '<p class="muted">当前筛选范围没有来源。</p>'}${data.sources_total>data.sources.length ? `<p class="muted">先展示 ${data.sources.length} 条引用，共 ${data.sources_total} 条。</p>` : ""}</div>${relations ? `<div class="detail-section"><h3>真实追问</h3><ul class="variant-list">${relations}</ul></div>` : ""}<div class="detail-section"><h3>我的复习记录</h3><form id="review-form" class="review-form"><div class="review-fields"><label>复习状态<select id="review-status">${["UNSEEN","WEAK","REVIEWED","MASTERED"].map(status=>`<option value="${status}" ${current===status ? "selected" : ""}>${labels[status]}</option>`).join("")}</select></label><label>自评得分<select id="review-score"><option value="">不评分</option>${[0,1,2,3,4,5].map(score=>`<option value="${score}">${score} / 5</option>`).join("")}</select></label></div><label>笔记<textarea id="review-note" rows="2" maxlength="2000" placeholder="记录答题思路、遗漏点或下一步要补的内容"></textarea></label><div id="review-notice" class="notice" role="status" hidden></div><button class="button primary" id="review-button" type="submit">保存复习记录</button></form></div><div class="detail-foot"><span>题目编号 ${escapeHTML(id)}</span><button class="text-button" data-issue="${escapeHTML(id)}">⚑ 记录这道题的问题</button></div>`;
    $("detail-content").querySelector(".variant-list").closest(".detail-section").insertAdjacentHTML("afterend",sourceIssuesHTML(data.source_issues));
    $("review-form").addEventListener("submit",saveReview);
    const usageSection=document.createElement("section");usageSection.className="detail-section";usageSection.id="detail-usage";
    usageSection.innerHTML=detailUsageHTML(data.usage,reviewState);$("detail-content").querySelector(".detail-stats").after(usageSection);
    $("review-note").value=reviewState.note || "";
    $("review-score").value=reviewState.last_score ?? "";
  } catch(error) { if(sequence===state.detailSequence) $("detail-content").innerHTML=empty("题目详情暂时不可用",error.message); }
}

async function saveReview(event) {
  event.preventDefault(); const detail=state.detail; if(!detail) return;
  const button=$("review-button"), score=$("review-score").value;
  const payload={idempotency_key:crypto.randomUUID(),items:[{canonical_question_id:detail.canonical_question_id,status:$("review-status").value,note:$("review-note").value,score:score==="" ? null : Number(score),expected_version:detail.review_version}]};
  button.disabled=true;
  try { await api("api/review",{method:"POST",body:payload}); if(state.detail===detail) { detail.review_version+=1; notice("review-notice","复习记录已保存。","info"); $("detail-content").querySelector(".question-meta").lastElementChild.textContent=labels[payload.items[0].status]; } toast("复习记录已保存"); if(state.page==="library") await search(); if(state.page==="usage")await loadUsage(usageOffset);
    try{
      const updated=await api("api/review/state",{params:{canonical_question_ids:detail.canonical_question_id}});
      if(state.detail===detail && $("detail-usage"))$("detail-usage").innerHTML=detailUsageHTML(detail.usage,updated.data.states[detail.canonical_question_id] || {});
    }catch{if(state.detail===detail)notice("review-notice","复习记录已保存，统计暂未刷新；重新打开详情即可读取。","info");}
  }
  catch(error) { if(state.detail?.canonical_question_id===detail.canonical_question_id) notice("review-notice",error.message,"error"); }
  finally { if(button.isConnected) button.disabled=false; }
}

async function showSource({revision_id,path,start_line=1,end_line=1}) {
  const sequence=++state.sourceSequence; $("source-title").textContent=path ? `本地原文 · ${path}` : "来源快照 · 原文"; $("source-caption").textContent="正在读取…"; $("source-content").innerHTML=loading(); if(!$("source-dialog").open) $("source-dialog").showModal();
  try {
    const response=await api(path ? "api/corpus/source" : `api/sources/${encodeURIComponent(revision_id)}`,{params:path ? {path} : {}});
    if(sequence!==state.sourceSequence) return;
    $("source-caption").textContent=path ? "本地文件内容。导入后的题目引用保存于不可变快照。" : `来源快照 · 引用位于第 ${start_line}–${end_line} 行`;
    $("source-content").innerHTML=response.data.markdown.split("\n").map((line,index)=>`<div class="source-line ${!path && index+1>=start_line && index+1<=end_line ? "highlight" : ""}"><span class="line-number">${index+1}</span><span class="line-text">${escapeHTML(line) || " "}</span></div>`).join("");
    $("source-content").querySelector(".highlight")?.scrollIntoView({block:"center"});
  } catch(error) { if(sequence===state.sourceSequence) $("source-content").innerHTML=empty("原文暂时不可用",error.message); }
}

function clarificationHTML(clarification,showQuestion=true) {
  if(!clarification)return "";
  const collection=clarification.collection_selection,
    choices=collection ? collection.choices : (clarification.options || []).map(option=>({message:option,label:option})),
    label=collection ? collection.stage==="categories" ? "选择一个分类，也可以查看全量" : "选择浏览方式" : "选择一个方向继续";
  const countHTML=choice=>{
    const counts=choice.counts;
    if(!counts || !Number.isInteger(counts.visible) || counts.visible<0)return "";
    const pending=Number.isInteger(counts.pending) && counts.pending>0 ? ` · ${counts.pending} 道含待核验来源` : "";
    return `<small class="choice-count">可浏览 ${escapeHTML(counts.visible)} 道${escapeHTML(pending)}</small>`;
  };
  return `<div class="clarification">${showQuestion ? `<p>${escapeHTML(clarification.question)}</p>` : ""}${collection?.classification_notice ? `<p class="collection-classification-notice">${escapeHTML(collection.classification_notice)}</p>` : ""}${choices.length ? `<div class="clarification-label">${label}</div><div class="clarification-choices${collection ? " collection-choices" : ""}" role="group" aria-label="澄清选项">${choices.map((choice,index)=>`<button type="button" class="button secondary" data-clarification="${escapeHTML(choice.message)}"><span class="choice-number" aria-hidden="true">${index+1}</span><span class="choice-copy"><span>${escapeHTML(choice.label)}</span>${countHTML(choice)}</span><span class="choice-arrow" aria-hidden="true">↗</span></button>`).join("")}</div>` : ""}<small class="clarification-hint">也可以直接补充${collection ? "筛选条件" : "你的具体场景"}。</small></div>`;
}

function canRequery(origin){
  const action=origin.context?.planning?.spec?.action;
  return Boolean(origin.query) && (!action || ["SEARCH","LIST","STATS","NEXT","CLARIFY"].includes(action));
}

function syncContinuationActions(){
  for(const reply of $("chat-messages").querySelectorAll(".chat-message.assistant")){
    const origin={context:{run_id:reply.dataset.runId,conversation_id:reply.dataset.conversationId}};
    for(const button of reply.querySelectorAll("[data-clarification],.chat-next")){
      const action=button.classList.contains("chat-next") ? "next" : "clarification";
      const active=window.InterviewWorkspace.canContinueAnswer(origin,state.chatConversation,state.chatContinuation,action,state.chatBusy);
      button.disabled=!active;
      button.title=active ? (action==="next" ? "继续当前列表" : "补充当前待澄清的需求") : state.chatBusy ? "请等待当前问答完成" : action==="next" ? "这是历史列表，请重新检索后继续翻页" : "这轮澄清已结束，请在输入框补充当前需求";
      if(action==="next")button.textContent=active || state.chatBusy ? (reply.dataset.nextRequiresProcessing==="true" ? "继续核验并翻页 →" : "下一页 →") : "历史列表 · 下一页";
    }
    const clarification=reply.querySelector(".clarification .clarification-hint");
    if(clarification)clarification.textContent=window.InterviewWorkspace.canContinueAnswer(origin,state.chatConversation,state.chatContinuation,"clarification") ? "也可以直接补充你的具体场景。" : "这轮澄清已结束；仍可在输入框提出新的需求。";
    const requeryButton=reply.querySelector(".chat-requery");if(requeryButton)requeryButton.disabled=state.chatBusy;
  }
}

function answerIntroHTML(data) {
  const notice=window.InterviewWorkspace.answerNotice(data);
  return `<div class="assistant-summary"><span class="assistant-avatar">面</span><div class="answer-text markdown-body">${window.InterviewMarkdown.renderMarkdown(data.answer)}</div></div>${notice ? `<div class="answer-caption answer-basis">${escapeHTML(notice)}</div>` : ""}`;
}

function renderAssistant(reply,data,message,meta=data.facts?.meta || {}) {
  const facts=data.facts || {},action=data.intent || data.planning?.spec?.action,
    rows=action==="COUNT" ? [] : facts.data || facts.groups || facts.questions || (facts.canonical_question_id ? [facts] : []);
  const origin=window.InterviewWorkspace.feedbackOrigin(message,data);
  reply.dataset.runId=origin.context.run_id || "";reply.dataset.conversationId=origin.context.conversation_id || "";reply.dataset.nextRequiresProcessing=String(Boolean(scopeWorksetProgress(meta)?.next_requires_processing));
  const scope=pickFilters(meta.applied_filters || {});
  const scopeSummary=scopeCandidateSummary(meta),
    relevance=scopeSummary || {VERIFIED:"已筛选相关题",UNVERIFIED:"原始召回候选",UNAVAILABLE:"相关性核验未完成"}[meta.relevance_status];
  const clarification=window.InterviewWorkspace.clarificationFor(data);
  reply.innerHTML=`${answerIntroHTML(data)}${clarification ? clarificationHTML(clarification,data.answer!==clarification.question) : ""}${relevance ? `<div class="answer-caption">${escapeHTML(relevance)}${!scopeSummary && meta.returned_count!==undefined ? ` · ${meta.returned_count} 道` : ""}</div>` : ""}${(facts.components || []).map(c=>`<details><summary>${escapeHTML(c.answer)}</summary>${(c.facts.data || []).map(resultRow).join("")}</details>`).join("")}${data.warnings?.length ? `<p class="notice">${escapeHTML(data.warnings.join("；"))}</p>` : ""}<div class="answer-results">${Array.isArray(rows) && rows.length ? rows.map(resultRow).join("") : scopeWorksetEmptyHTML(meta)}</div><div class="answer-actions">${meta.pagination?.next_cursor ? `<button class="text-button chat-next">${scopeNextLabel(meta)}</button>` : ""}${canRequery(origin) ? '<button class="text-button chat-requery">↻ 重新检索</button>' : ""}<button class="text-button chat-report">⚑ 反馈</button></div><details class="answer-evidence"><summary>来源与执行过程</summary><pre>${escapeHTML(pretty({run_id:data.run_id,intent:data.intent,planning:data.planning,tool_trace:data.tool_trace,meta}))}</pre></details>`;
  reply.addEventListener("click",event=>{
    const button=event.target.closest("button");if(!button)return;event.stopPropagation();
    if(button.dataset.detail)showDetail(button.dataset.detail,scope,origin);
    else if(button.dataset.issue!==undefined)openFeedback(button.dataset.issue,origin);
    else if(button.classList.contains("chat-report"))openFeedback(null,origin);
    else if(button.classList.contains("chat-requery"))requery(message,[],"chat",origin);
    else if(button.classList.contains("chat-next") || button.dataset.clarification){
      const action=button.classList.contains("chat-next") ? "next" : "clarification";
      if(!window.InterviewWorkspace.canContinueAnswer(origin,state.chatConversation,state.chatContinuation,action,state.chatBusy))return;
      if(action==="clarification"){button.classList.add("selected");button.setAttribute("aria-pressed","true");}
      $("chat-input").value=action==="next" ? "下一页" : button.dataset.clarification;sendChat();
    }
  });
}

function startQueryProgress(reply,{follow=true,signal}={}) {
  const started=performance.now(),steps=[];let finished=false,answerIdentity=null;
  reply.classList.add("is-running");reply.setAttribute("aria-busy","true");
  reply.innerHTML='<div class="assistant-summary"><span class="assistant-avatar">面</span><div class="live-answer"><p class="query-status" role="status"><span class="activity-dot" aria-hidden="true"></span><span class="query-stage-label">已收到，正在开始…</span><span class="query-elapsed">0 秒</span></p><div class="streamed-question markdown-body" hidden></div><div class="streamed-answer answer-text markdown-body" hidden></div></div></div><details class="query-progress" open><summary>执行过程</summary><ol></ol></details><p class="query-connection" hidden></p>';
  const progress=reply.querySelector(".query-progress"),list=progress.querySelector("ol");
  const followOutput=()=>{
    if(follow && document.documentElement.scrollHeight-window.innerHeight-window.scrollY<200)
      reply.scrollIntoView({block:"end",behavior:"auto"});
  };
  const answerNode=reply.querySelector(".streamed-answer");
  const answerStream=window.InterviewAnswerStream.createAnswerStream({render(text){
    answerNode.hidden=!text;answerNode.innerHTML=window.InterviewMarkdown.renderMarkdown(text);followOutput();
  }});
  const abort=()=>answerStream.stop();
  signal?.addEventListener("abort",abort,{once:true});
  const elapsed=()=>reply.querySelector(".query-elapsed").textContent=`${Math.floor((performance.now()-started)/1000)} 秒`;
  const timer=setInterval(elapsed,1000);
  function update(event){
    if(finished)return;
    if(event.type==="connection"){
      const connection=reply.querySelector(".query-connection");connection.hidden=false;
      connection.textContent="连接中断，正在恢复本次问答的进度…";return;
    }
    reply.querySelector(".query-connection").hidden=true;
    if(event.type==="answer_delta"){
      reply.querySelector(".streamed-question").hidden=true;
      const identity=`${event.model_call ?? 0}:${event.call_index ?? 0}`;
      if(answerIdentity!==null && identity!==answerIdentity)answerStream.reset();
      answerIdentity=identity;
      if(typeof event.text==="string")answerStream.setText(event.text);
      else answerStream.append(event.delta);
      reply.querySelector(".query-stage-label").textContent="正在生成回答";return;
    }
    if(event.type==="clarification_delta"){
      const draft=reply.querySelector(".streamed-question");draft.hidden=false;draft.innerHTML=window.InterviewMarkdown.renderMarkdown(event.text);
      reply.querySelector(".query-stage-label").textContent="正在生成澄清问题";followOutput();return;
    }
    const step=window.InterviewWorkspace.queryStage(event);if(!step)return;
    reply.querySelector(".query-stage-label").textContent=step.label;
    const last=steps.at(-1);
    if(last?.key!==step.key){
      list.lastElementChild?.classList.remove("active");
      const item=document.createElement("li");item.className="active";item.textContent=step.label;list.append(item);
      steps.push(step);
    }
    followOutput();
  }
  return {update,get text(){return answerStream.text;},async complete(answer){
    if(typeof answer==="string" && !finished){
      reply.querySelector(".streamed-question").hidden=true;
      await answerStream.finish(answer);
    }
    if(signal?.aborted)throw new DOMException("查询已取消","AbortError");
  },finish(status){
    if(finished)return;finished=true;
    answerStream.stop();signal?.removeEventListener("abort",abort);
    clearInterval(timer);reply.classList.remove("is-running");reply.removeAttribute("aria-busy");
    const duration=Math.round((performance.now()-started)/1000);
    if(status==="completed" && steps.length){
      const details=document.createElement("details");details.className="query-progress completed-progress";
      const summary=document.createElement("summary");summary.textContent=`已完成 · ${duration} 秒 · 查看执行过程`;
      for(const item of list.children)item.classList.remove("active");
      details.append(summary,list);reply.querySelector(".assistant-summary").after(details);
    }
  }};
}

function friendlyErrorReason(code) {
  const mapped={
    QUERY_DEADLINE_EXCEEDED:"本次处理超时，可以稍后重试。",
    QUERY_CANCELLED:"本次问答已停止。",
    MODEL_PROVIDER_TIMEOUT:"模型响应超时，可以稍后重试。",
    MODEL_PROVIDER_UNAVAILABLE:"模型暂时不可用，可以稍后重试。",
    MODEL_PROVIDER_HTTP_401:"模型接口鉴权失败（HTTP 401），请检查 API Key 与 Base URL 是否匹配。",
    MODEL_PROVIDER_HTTP_403:"模型接口拒绝访问（HTTP 403），请检查账号权限或套餐状态。",
    MODEL_PROVIDER_HTTP_400:"模型接口请求被拒（HTTP 400），请检查模型名、端点或套餐订阅状态。",
    MODEL_PROVIDER_HTTP_429:"模型接口触发限流（HTTP 429），请稍后重试。",
    QUERY_RELEVANCE_UNAVAILABLE:"本次语义核验未完成，结果未作为成功查询保存，请重试。",
    STREAM_INCOMPLETE:"响应中断，请恢复本次问答。",
  }[code];
  if(mapped) return mapped;
  if(typeof code==="string" && /^MODEL_PROVIDER_HTTP_5\d\d$/.test(code)) return `模型上游服务异常（HTTP ${code.slice(-3)}），请稍后重试。`;
  return code || "可恢复原请求继续处理。";
}

function appendStoredTurns(turns,prepend=false) {
  if(turns.length)$("page-chat").querySelector(".chat-intro").hidden=true;
  const fragment=document.createDocumentFragment();
  for(const turn of turns){
    const user=document.createElement("div");user.className="chat-message user";user.textContent=turn.message;fragment.append(user);
    const reply=document.createElement("div");reply.className="chat-message assistant";
    if(turn.status==="SUCCEEDED")renderAssistant(reply,{...turn.result,run_id:turn.run_id},turn.message);
    else reply.innerHTML=empty("本次问答未完成",friendlyErrorReason(turn.error_code));
    fragment.append(reply);
  }
  if(prepend)$("chat-messages").prepend(fragment);else $("chat-messages").append(fragment);
  syncContinuationActions();
}

async function requery(message,feedbackIds=[],kind="chat",origin=null) {
  if(kind==="chat" && state.chatBusy){toast("请等待当前问答完成后重新检索。");return;}
  const conversation=kind==="chat" ? state.chatConversation : state.libraryConversation;
  const body={...window.InterviewWorkspace.requeryBody(message,conversation,feedbackIds,origin),request_id:crypto.randomUUID()};
  if(kind==="chat"){navigate("chat");await sendChat(null,body);}
  else{
    navigate("library");$("query").value=message;
    if(origin?.context?.filters)reflectFilters(origin.context.filters);
    const originalPlan=origin?.context?.planning?.spec;
    if(body.requery_of_run_id && originalPlan?.pipeline)$("search-pipeline").value=originalPlan.pipeline;
    if(!body.requery_of_run_id){body.filters=origin?.context?.filters || filters();body.pipeline=$("search-pipeline").value;body.page_size=Number($("result-limit").value);}
    await search(null,false,null,body);
  }
}

async function sendChat(event,retryBody=null) {
  event?.preventDefault();
  if(window.InterviewTenant && !window.InterviewTenant.requireAccount())return;
  const message=retryBody?.message || $("chat-input").value.trim(); if(!message || state.chatBusy) return;
  state.chatBusy=true;state.chatContinuation=null;syncContinuationActions(); $("chat-button").disabled=true; $("chat-input").value="";
  chatController=new AbortController();$("chat-cancel").hidden=false;$("chat-button").hidden=true;
  const user=document.createElement("div"); user.className="chat-message user"; user.textContent=message; $("chat-messages").append(user);
  const reply=document.createElement("div"); reply.className="chat-message assistant";$("chat-messages").append(reply);
  const progress=startQueryProgress(reply,{signal:chatController.signal});let outcome="failed";
  $("page-chat").querySelector(".chat-intro").hidden=true;reply.scrollIntoView({block:"end"});
  try {
    const body=retryBody || {message,request_id:crypto.randomUUID(),conversation_id:state.chatConversation?.id || null,expected_version:state.chatConversation?.version ?? null};
    const response=healthSnapshot?.query_router_enabled ? await agentQuery(body,chatController.signal,"chat",progress.update) :
      await api("api/agent/chat",{method:"POST",body,signal:chatController.signal}), data=response.data;
    await progress.complete(data.answer);
    if(data.conversation_id) state.chatConversation={id:data.conversation_id,version:data.conversation_version};
    state.chatContinuation=window.InterviewWorkspace.answerContinuation(data);
    const followAnswer=document.documentElement.scrollHeight-window.innerHeight-window.scrollY<200;
    renderAssistant(reply,data,message,response.meta);
    outcome="completed";
    progress.finish(outcome);
    if(followAnswer)reply.scrollIntoView({block:reply.offsetHeight<window.innerHeight-$("chat-form").offsetHeight-40 ? "end" : "start"});
    $("chat-intro-placeholder")?.remove();
    loadConversations();
    await refreshWorkspaceForResult(response.meta);
  } catch(error) {
    const cancelled=error.name==="AbortError";
    const reason=friendlyErrorReason(error.message);
    const partialRows=error.partial?.facts?.data || [];
    const partialHtml=partialRows.length ? `<p>以下为已完成步骤的结果，可恢复本次问答继续处理。</p>${partialRows.map(resultRow).join("")}` :
      (error.partial ? `<p class="muted">可点击上方“恢复本次问答”或调整问法重新检索。</p>` : "");
    reply.innerHTML=(progress.text ? answerIntroHTML({answer:progress.text}) : "")+empty(cancelled ? "本次问答已停止" : "本次问答未完成",cancelled ? "可以修改问题后再次发送。" : reason)+partialHtml;
  }
  finally { progress.finish(outcome);state.chatBusy=false;syncContinuationActions(); $("chat-button").disabled=false;$("chat-button").hidden=false;$("chat-cancel").hidden=true; }
}

let historyCursor=null,historyTurnCursor=null,historySequence=0,historyOpenSequence=0;
async function loadConversations(more=false){
  const sequence=++historySequence;
  try{
    const response=await api("api/conversations",{params:{q:$("history-query").value.trim(),cursor:more ? historyCursor : null,limit:20}});
    if(sequence!==historySequence)return;
    historyCursor=response.data.next_cursor;$("conversation-more").hidden=!historyCursor;
    const html=response.data.items.map(c=>`<button class="history-item ${c.conversation_id===state.chatConversation?.id ? "selected" : ""}" data-conversation="${escapeHTML(c.conversation_id)}" title="${escapeHTML(c.title)}">${escapeHTML(c.title)}</button>`).join("");
    if(more)$("conversation-list").insertAdjacentHTML("beforeend",html);else $("conversation-list").innerHTML=html || '<p class="muted">暂无对话</p>';
  }catch(error){$("conversation-list").textContent=error.message;}
}

async function openConversation(id,older=false){
  if(state.chatBusy){toast("当前问答仍在执行，可以先停止再切换对话。");return;}
  const sequence=++historyOpenSequence;
  const response=await api(`api/conversations/${encodeURIComponent(id)}`,{params:{cursor:older ? historyTurnCursor : null}}),c=response.data;
  if(sequence!==historyOpenSequence || state.chatBusy)return;
  if(!older){state.chatConversation={id:c.conversation_id,version:c.version};state.chatContinuation=window.InterviewWorkspace.historyContinuation(c);sessionStorage.setItem("chatConversation",JSON.stringify(state.chatConversation));$("chat-messages").replaceChildren();sessionStorage.removeItem("chatPending");$("chat-retry").hidden=true;}
  historyTurnCursor=c.next_cursor;$("chat-history-more").hidden=!historyTurnCursor;
  appendStoredTurns(c.turns,older);navigate("chat");loadConversations();
}

async function loadQueryMemory(){
  const response=await api("api/query-memory");
  $("query-memory-list").innerHTML=response.data.length ? response.data.map(m=>`<article class="card memory-card"><div><span class="pill">${m.active ? "已记住" : "待应用反馈"} · v${m.version}</span><h3>${escapeHTML(m.query)}</h3><p>${escapeHTML(m.correction)}</p></div><button class="text-button" data-memory="${escapeHTML(m.feedback_id)}" data-active="${m.active}" data-version="${m.version}">${m.active ? "停用记忆" : "记住这条纠正"}</button></article>`).join("") : empty("暂无查询经验","反馈后可以记住纠正，并导出回归样本。");
}

let ingestSequence=0;
async function loadIngest() {
  const sequence=++ingestSequence;
  try {
    const [health,runs,documents]=await Promise.all([api("api/health"),api("api/ingest/runs"),api("api/corpus/documents")]);
    if(sequence!==ingestSequence) return;
    if($("ingest-notice").classList.contains("error")) notice("ingest-notice");
    renderHealth(health.data);
    $("ingest-runs").innerHTML=runs.data.length ? runs.data.slice(0,8).map(run=>{
      const complete=run.completed_documents ?? Math.min(run.total_documents,run.processed_documents+run.skipped_documents+run.failed_documents+run.needs_review_documents);
      const percent=run.total_documents ? Math.min(100,complete/run.total_documents*100) : (run.status==="SUCCEEDED" ? 100 : 0);
      const file=documents.data.find(item=>item.path===run.current_path), stage=file?.stage || run.current_stage;
      return `<article class="card run-card"><div class="run-title"><div><b>${run.mode==="reindex" ? "同步检索索引" : "面经导入"}</b><div class="run-time">${escapeHTML(timestamp(run.start_time))} · ${escapeHTML(run.run_id.slice(0,8))}</div></div><span class="pill ${["FAILED","PARTIAL_FAILURE"].includes(run.status) ? "orange" : "green"}">${escapeHTML(labels[run.status] || run.status)}</span></div><div class="progress"><div style="width:${percent}%"></div></div><div class="run-counts"><span>处理 ${complete} / ${run.total_documents} 篇</span><span>已生效 ${Math.max(0,run.processed_documents-run.excluded_documents)} 篇</span><span>已排除 ${run.excluded_documents} 篇</span><span>跳过 ${run.skipped_documents} 篇</span><span>失败 ${run.failed_documents} 篇</span><span>提取 ${run.processed_questions} 次提问</span></div>${run.current_path ? `<p class="muted">当前：${escapeHTML(run.current_path)}${stage ? ` · ${escapeHTML(labels[stage] || stage)}` : ""}</p>` : ""}${run.failed_paths.length || run.index_error || run.last_error ? `<div class="run-errors">${run.last_error ? `本批次最近失败：${escapeHTML(run.last_error)} ` : ""}${run.index_error ? `索引提示：${escapeHTML(run.index_error)}` : ""}${run.failed_paths.length ? `<details><summary>本批次 ${run.failed_paths.length} 篇失败记录</summary>${run.failed_paths.map(escapeHTML).join("<br>")}</details>` : ""}</div>` : ""}${["FAILED","PARTIAL_FAILURE"].includes(run.status) ? `<button class="text-button" data-retry="${escapeHTML(run.run_id)}">重试失败任务 ↗</button>` : ""}</article>`;
    }).join("") : empty("还没有导入任务","选择下方文件，或导入整个目录中的新增和修改文件。");
    state.documents=documents.data; renderDocuments();
  } catch(error) { if(sequence===ingestSequence) notice("ingest-notice",error.message,"error"); }
}

function renderDocuments() {
  const query=$("document-query").value.trim().toLocaleLowerCase(), status=$("document-status").value;
  const rows=state.documents.filter(item=>(!query || item.path.toLocaleLowerCase().includes(query)) && window.InterviewWorkspace.matchesDocumentStatus(item,status));
  $("document-caption").textContent=`共 ${state.documents.length} 篇 · 当前显示 ${rows.length} 篇`;
  $("document-list").innerHTML=rows.length ? rows.map(item=>`<div class="document-row"><input type="checkbox" data-document="${escapeHTML(item.path)}" aria-label="选择 ${escapeHTML(item.title)}" ${state.selected.has(item.path) ? "checked" : ""}><span class="document-name">${escapeHTML(item.title)}${item.status==="RUNNING" && item.stage ? `<small class="muted"> · ${escapeHTML(labels[item.stage] || item.stage)}</small>` : ""}${item.active_status && item.active_status!==item.status ? `<small class="muted"> · 当前版本${escapeHTML(labels[item.active_status] || item.active_status)}</small>` : ""}${item.exclusion_reason ? `<small class="muted"> · ${escapeHTML(item.exclusion_reason)}</small>` : ""}${item.error_code ? `<small class="muted"> · ${item.status==="FAILED" ? "失败原因" : "历史失败"}：${escapeHTML(item.error_detail || item.error_code)}</small>` : ""}</span><span class="pill ${item.status==="INCLUDED" ? "green" : ["PENDING","FAILED","NEEDS_REVIEW"].includes(item.status) ? "orange" : ""}">${escapeHTML(labels[item.status] || item.status)}</span><button class="text-button" data-local-source="${escapeHTML(item.path)}">查看原文 ↗</button></div>`).join("") : empty("没有匹配的文件","试试其他文件名，或放宽状态筛选。");
  $("ingest-selected").disabled=!state.selected.size || state.ingestBusy;
  $("ingest-selected").textContent=state.selected.size ? `导入所选 ${state.selected.size} 篇` : "导入所选文件";
}

async function startIngest(mode,paths,runId) {
  if(state.ingestBusy) return; state.ingestBusy=true;
  ["ingest-changed","reindex","ingest-selected"].forEach(id=>$(id).disabled=true);
  notice("ingest-notice","正在提交后台任务…","info");
  try {
    const body={idempotency_key:crypto.randomUUID(),...(runId ? {} : {mode,...(paths ? {paths} : {})})};
    const response=await api(runId ? `api/ingest/runs/${encodeURIComponent(runId)}/retry-failed` : "api/ingest",{method:"POST",body});
    notice("ingest-notice",`任务已提交：${response.data.run_id.slice(0,8)}。可在下方查看进度。`,"info");
    state.selected.clear(); await loadIngest();
  } catch(error) { notice("ingest-notice",error.message,"error"); }
  finally { state.ingestBusy=false; ["ingest-changed","reindex"].forEach(id=>$(id).disabled=false); renderDocuments(); }
}

function openFeedback(questionId=null, supplied=null) {
  const row=state.detail?.canonical_question_id===questionId ? state.detail : (state.page==="usage" ? state.usageRows : state.rows).find(item=>item.canonical_question_id===questionId);
  const origin=supplied || (row===state.detail ? state.detail?.origin : null) ||
    window.InterviewWorkspace.feedbackOrigin(state.diagnostic?.query || $("query").value.trim(),{meta:state.diagnostic?.meta || {}},"library");
  state.feedbackContext={...origin,canonical_question_id:questionId || null,context:{...origin.context,
    question:row ? {canonical_question_id:row.canonical_question_id,canonical_text:row.canonical_text,topic_id:row.topic_id,retrieval:row.retrieval} : null}};
  $("feedback-note").value=""; notice("feedback-notice");
  $("feedback-remember").checked=false;$("feedback-requery").hidden=!canRequery(origin);
  $("feedback-context-caption").textContent=`查询：${state.feedbackContext.query || "无特定查询"}${questionId ? `\n题目：${row?.canonical_text || questionId}` : ""}`;
  if(!$("feedback-dialog").open) $("feedback-dialog").showModal(); $("feedback-note").focus();
}

async function saveFeedback(event) {
  event.preventDefault(); const button=$("save-feedback"); button.disabled=true;
  $("feedback-requery").disabled=true;
  const context=state.feedbackContext || {};
  try {
    const saved=await api("api/feedback",{method:"POST",body:{category:$("feedback-category").value,note:$("feedback-note").value.trim(),query:context.query || "",canonical_question_id:context.canonical_question_id || null,context:context.context || {},run_id:context.context?.run_id || null,request_id:context.context?.request_id || null}});
    if($("feedback-remember").checked && $("feedback-category").value==="IRRELEVANT" && context.query){
      try{await api(`api/query-memory/${saved.data.id}`,{method:"PATCH",body:{active:true,expected_version:0}});}
      catch(error){toast(`反馈已保存，记忆未保存：${error.message}`);}
    }
    $("feedback-dialog").close(); toast("反馈已保存，原问答与完整结果已留证"); if(state.page==="feedback") await loadFeedback();
    if(event.submitter?.id==="feedback-requery")await requery(context.query,[saved.data.id],context.kind || "library",context);
  } catch(error) { notice("feedback-notice",error.message,"error"); }
  finally { button.disabled=false;$("feedback-requery").disabled=false; }
}

async function loadFeedback() {
  $("feedback-list").innerHTML=loading("正在读取问题记录…");
  try {
    const response=await api("api/feedback",{params:{limit:200}}); state.feedback=response.data;
    $("feedback-list").innerHTML=state.feedback.length ? state.feedback.map(item=>`<article class="card feedback-card"><div class="run-title"><span class="pill orange">${escapeHTML(labels[item.category] || item.category)}</span><span class="run-time">${escapeHTML(timestamp(item.created_at))}</span></div><h3>${escapeHTML(item.note)}</h3>${item.query ? `<p>当时的查询：${escapeHTML(item.query)}</p>` : ""}${item.canonical_question_id ? `<button class="text-button" data-detail="${escapeHTML(item.canonical_question_id)}" data-feedback-id="${escapeHTML(item.id)}">打开对应题目 ↗</button>` : ""}<details class="advanced"><summary>查看保存的上下文</summary><pre>${escapeHTML(pretty(item.context))}</pre></details></article>`).join("") : empty("还没有问题记录","检索或查看题目时，点击旗帜按钮就能把问题和上下文一起留下来。");
  } catch(error) { $("feedback-list").innerHTML=empty("问题记录暂时不可用",error.message); }
}

function navigate(page) {
  if(!["library","chat","ingest","feedback","preferences","annotations","usage"].includes(page)) page="chat"; state.page=page;
  document.querySelectorAll(".page").forEach(node=>node.hidden=node.id!==`page-${page}`);
  document.querySelectorAll(".nav-item").forEach(node=>{node.classList.toggle("active",node.dataset.page===page);node.setAttribute("aria-current",node.dataset.page===page ? "page" : "false");});
  $("breadcrumb-page").textContent={library:"题库与检索",chat:"面经问答",ingest:"导入与状态",feedback:"问题记录",preferences:"查询偏好",annotations:"分类核验",usage:"使用与复习"}[page];
  history.replaceState(null,"",`#${page}`);
  if(!window.InterviewTenant || window.InterviewTenant.canUseWorkspace()){
    if(page==="ingest") loadIngest(); if(page==="feedback") loadFeedback();
    if(page==="preferences")loadPreferences();
    if(page==="annotations")loadAnnotations();
    if(page==="usage")loadUsage();
    if(page==="library" && workspaceInitialized && !libraryInitialized)search();
  }
  document.body.dataset.page=page;
}

document.addEventListener("click",event=>{
  const button=event.target.closest("button"); if(!button) return;
  if(button.dataset.page) navigate(button.dataset.page);
  if(button.dataset.close) $(button.dataset.close).close();
  if(button.dataset.detail){
    const record=button.dataset.feedbackId ? state.feedback.find(item=>item.id===button.dataset.feedbackId) : null;
    const usageRow=button.closest("#usage-results") ? state.usageRows.find(row=>row.canonical_question_id===button.dataset.detail) : null;
    showDetail(button.dataset.detail,usageRow ? usageFilters() : record ? record.context?.filters || {} : button.closest("#detail-dialog") ? state.detail?.filters : state.diagnostic?.filters || filters(),
      usageRow ? usageOrigin(usageRow) : record ? {query:record.query,context:record.context} : button.closest("#detail-dialog") ? state.detail?.origin : null);
  }
  if(button.dataset.issue !== undefined) openFeedback(button.dataset.issue || null,
    button.closest("#usage-results") ? usageOrigin(state.usageRows.find(row=>row.canonical_question_id===button.dataset.issue)) : null);
  if(button.dataset.sourceIndex !== undefined) showSource(state.detail.sources[Number(button.dataset.sourceIndex)]);
  if(button.dataset.localSource) showSource({path:button.dataset.localSource});
  if(button.dataset.retry) startIngest(null,null,button.dataset.retry);
  if(button.dataset.query) { $("query").value=button.dataset.query; search(); }
  if(button.dataset.chat) { $("chat-input").value=button.dataset.chat; sendChat(); }
});
document.addEventListener("change",event=>{if(event.target.dataset.document) { const path=event.target.dataset.document; event.target.checked ? state.selected.add(path) : state.selected.delete(path); renderDocuments(); }});
$("search-form").addEventListener("submit",event=>{event.preventDefault();search();});
$("filter-topic").addEventListener("change",()=>{subtopicOptions();search(null,true,"topic_l1");});
const filterControls={"filter-subtopic":"topic_l2","filter-company":"company","filter-round":"round","filter-type":"question_type","filter-coding":"coding_focus","filter-response":"response_form","filter-annotation":"annotation_status"};
[...Object.keys(filterControls),"search-pipeline","browse-sort","result-limit"].forEach(id=>$(id).addEventListener("change",()=>search(null,true,filterControls[id] || null)));
$("results-next").addEventListener("click",()=>search(state.nextCursor));
function newChat(){
  if(state.chatBusy){toast("请先停止当前问答，再开始新对话。");return;}
  ++historyOpenSequence;state.chatConversation=null;state.chatContinuation=null;sessionStorage.removeItem("chatConversation");sessionStorage.removeItem("chatPending");$("chat-retry").hidden=true;$("chat-messages").replaceChildren();$("page-chat").querySelector(".chat-intro").hidden=false;historyTurnCursor=null;$("chat-history-more").hidden=true;navigate("chat");loadConversations();$("chat-input").focus();
}
$("chat-reset").addEventListener("click",newChat);
$("sidebar-new-chat").addEventListener("click",newChat);
$("history-toggle").addEventListener("click",()=>{document.body.classList.toggle("history-visible");loadConversations();});
$("conversation-list").addEventListener("click",event=>{const button=event.target.closest("[data-conversation]");if(button)openConversation(button.dataset.conversation).catch(error=>toast(error.message));});
$("conversation-more").addEventListener("click",()=>loadConversations(true));
$("chat-history-more").addEventListener("click",()=>openConversation(state.chatConversation.id,true).catch(error=>toast(error.message)));
let historyTimer;$("history-query").addEventListener("input",()=>{clearTimeout(historyTimer);historyTimer=setTimeout(()=>loadConversations(),250);});
$("browse-button").addEventListener("click",()=>{$("query").value="";search();});
$("reset-filters").addEventListener("click",()=>{["filter-topic","filter-company","filter-round","filter-type","filter-coding","filter-response","filter-annotation","filter-review"].forEach(id=>$(id).value="");state.listRequest=null;state.libraryConversation=null;sessionStorage.removeItem("libraryConversation");subtopicOptions();search();});
$("chat-form").addEventListener("submit",sendChat);
$("chat-input").addEventListener("keydown",event=>{if(event.key==="Enter" && !event.shiftKey && !event.isComposing){event.preventDefault();sendChat();}});
$("feedback-form").addEventListener("submit",saveFeedback);
["open-general-feedback","report-results","new-feedback"].forEach(id=>$(id).addEventListener("click",()=>openFeedback()));
$("refresh-feedback").addEventListener("click",loadFeedback);
$("refresh-workspace").addEventListener("click",()=>{refreshWorkspace();if(state.page==="ingest")loadIngest();else if(state.page==="library")search();else if(state.page==="usage")loadUsage(usageOffset);});
$("refresh-ingest").addEventListener("click",()=>{loadIngest();refreshWorkspace();});
$("ingest-changed").addEventListener("click",()=>startIngest("changed"));
$("reindex").addEventListener("click",()=>startIngest("reindex",[]));
$("ingest-selected").addEventListener("click",()=>startIngest("changed",Array.from(state.selected)));
$("document-query").addEventListener("input",renderDocuments);$("document-status").addEventListener("change",renderDocuments);
$("copy-diagnostics").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(pretty(state.diagnostic));toast("排查信息已复制");}catch{$("search-diagnostics").open=true;const selection=window.getSelection();const range=document.createRange();range.selectNodeContents($("diagnostics-content"));selection.removeAllRanges();selection.addRange(range);toast("请复制已选中的排查信息");}});
$("export-feedback").addEventListener("click",()=>{const url=URL.createObjectURL(new Blob([pretty(state.feedback)],{type:"application/json;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download=`面经问题记录-${new Date().toLocaleDateString("sv-SE")}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
window.addEventListener("hashchange",()=>navigate(location.hash.slice(1)));
$("query-cancel").addEventListener("click",()=>searchController?.abort());
$("chat-cancel").addEventListener("click",()=>chatController?.abort());
$("query-retry").addEventListener("click",()=>{const body=JSON.parse(sessionStorage.getItem("libraryPending") || "null");if(body){$("query").value=body.message;search(null,false,null,body);}});
$("chat-retry").addEventListener("click",()=>{const body=JSON.parse(sessionStorage.getItem("chatPending") || "null");if(body)sendChat(null,body);});
$("preference-key").addEventListener("change",preferenceChoices);
$("preferences-form").addEventListener("submit",async event=>{
  event.preventDefault();const key=$("preference-key").value;
  try {
    const current=await api(`api/preferences/${key}`);
    const raw=$("preference-value").value;
    await api(`api/preferences/${key}`,{method:"PATCH",body:{value:key==="page_size" ? Number(raw) : raw,
      expected_version:current.data.version,source_message:"用户在查询偏好页明确保存"}});
    notice("preferences-notice","长期偏好已保存；明确的本次查询仍优先。","info");
    await loadPreferences();
  }catch(error){notice("preferences-notice",error.message,"error");}
});
$("preferences-list").addEventListener("click",async event=>{
  const button=event.target.closest("[data-delete-preference]");if(!button)return;
  try{await api(`api/preferences/${button.dataset.deletePreference}`,{method:"DELETE",
    params:{expected_version:Number(button.dataset.version)}});await loadPreferences();notice("preferences-notice","偏好已删除。","info");}
  catch(error){notice("preferences-notice",error.message,"error");}
});
$("query-memory-list").addEventListener("click",async event=>{
  const button=event.target.closest("[data-memory]");if(!button)return;button.disabled=true;
  try{await api(`api/query-memory/${button.dataset.memory}`,{method:"PATCH",body:{active:button.dataset.active!=="true",expected_version:Number(button.dataset.version)}});await loadQueryMemory();}
  catch(error){toast(error.message);button.disabled=false;}
});
$("export-learning").addEventListener("click",async()=>{
  try{const response=await api("api/query-memory/export"),url=URL.createObjectURL(new Blob([pretty(response.data)],{type:"application/json;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="feedback-regression.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  catch(error){toast(error.message);}
});
["filter-review","review-order"].forEach(id=>$(id).addEventListener("change",()=>search(null,true)));
setInterval(()=>{if(!document.hidden && state.page==="ingest" && !state.ingestBusy)loadIngest();},12000);

async function checkWorkspaceVersion(){
  if(document.hidden || state.chatBusy || $("search-button").disabled)return;
  const current=document.querySelector('meta[name="workspace-version"]')?.content;if(!current)return;
  try{
    const latest=await api("api/workspace/version");
    if(latest.version===current || $("workspace-update"))return;
    const button=document.createElement("button");button.id="workspace-update";button.className="workspace-update";
    button.textContent="界面已更新 · 刷新后继续";
    button.addEventListener("click",()=>{if(!state.chatBusy && !$("search-button").disabled)location.reload();else toast("请等待当前查询结束后刷新。");});
    document.body.append(button);
  }catch{}
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkWorkspaceVersion();});
setInterval(checkWorkspaceVersion,60000);

async function init(){
  if(window.InterviewTenant){
    await window.InterviewTenant.ready;
    if(!window.InterviewTenant.canUseWorkspace()){navigate(location.hash.slice(1));return;}
  }
  let restored=null,restoredFilters=null,restoredChatTurns=[];
  for(const key of ["libraryConversation","chatConversation"]){
    try{
      const saved=JSON.parse(sessionStorage.getItem(key) || "null");if(!saved?.id)continue;
      const response=await api(`api/conversations/${encodeURIComponent(saved.id)}`),c=response.data;
      state[key]={id:c.conversation_id,version:c.version};
      if(key==="libraryConversation"){
        const last=c.turns.filter(t=>t.status==="SUCCEEDED").at(-1);
        if(last){restored=last.result;$("query").value=c.turns.filter(t=>t.message!=="结构化列表操作").at(-1)?.message || "";restoredFilters=c.state.filters || {};
          state.listRequest=c.state.list_request ? {...c.state.list_request,cursor:null} : null;}
      }
      if(key==="chatConversation"){restoredChatTurns=c.turns;state.chatContinuation=window.InterviewWorkspace.historyContinuation(c);historyTurnCursor=c.next_cursor;$("chat-history-more").hidden=!historyTurnCursor;}
    }catch{sessionStorage.removeItem(key);}
  }
  for(const kind of ["library","chat"])$(kind==="library" ? "query-retry" : "chat-retry").hidden=!sessionStorage.getItem(`${kind}Pending`);
  navigate(location.hash.slice(1));
  try{const topics=await api("api/topics");state.taxonomy=topics.data.topics;for(const [l1,children] of Object.entries(state.taxonomy))for(const [l2,id] of Object.entries(children))state.topicLabels[id]=`${l1} / ${l2}`;topicOptions();}catch(error){notice("global-message",error.message,"error");}
  if(restoredChatTurns.length)appendStoredTurns(restoredChatTurns);
  await refreshWorkspace();
  loadConversations();
  if(!restored){
    try{
      const response=await api("api/preferences"),prefs=Object.fromEntries(response.data.filter(p=>p.active).map(p=>[p.key,p.value]));
      if(prefs.page_size){const size=String(prefs.page_size),selector=$("result-limit");if(!Array.from(selector.options).some(o=>o.value===size))selector.add(new Option(`${size} 条`,size));selector.value=size;}
      if(prefs.pipeline)$("search-pipeline").value=prefs.pipeline;
    }catch{}
  }
  if(restoredFilters){
    reflectFilters(restoredFilters);
  }
  workspaceInitialized=true;
  if(restored || state.page==="library")await search(null,false,null,null,restored);
}
window.addEventListener("interview:tenant-expired",()=>{
  ++state.workspaceEpoch;
  searchController?.abort();chatController?.abort();
  ++state.searchSequence;++historySequence;++historyOpenSequence;
  ++state.detailSequence;++state.sourceSequence;
  ++usageSequence;state.usageRows=[];usageSnapshot=null;usageOffset=0;
  workspaceInitialized=false;libraryInitialized=false;
  state.libraryConversation=null;state.chatConversation=null;state.chatContinuation=null;
  state.libraryCandidatePage=false;state.nextCursor=null;state.listRequest=null;
  state.feedback=[];state.feedbackContext=null;state.detail=null;state.rows=[];state.diagnostic=null;
  for(const id of ["chat-messages","conversation-list","feedback-list","preferences-list","query-memory-list","detail-content","results","source-content","source-title","source-caption","diagnostics-content"]){$(id).replaceChildren();}
  $("usage-results").replaceChildren();$("usage-window").textContent="登录后读取个人统计";$("usage-caption").textContent="";
  for(const id of ["usage-candidate-total","usage-unreturned-total","usage-unreviewed-total","usage-due-total"])$(id).textContent="—";
  for(const id of ["detail-dialog","source-dialog","feedback-dialog"]){if($(id).open)$(id).close();}
  $("query").value="";$("chat-input").value="";$("history-query").value="";$("chat-retry").hidden=true;$("query-retry").hidden=true;
});
init();
