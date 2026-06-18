<script lang="ts">
  import { onDestroy } from "svelte";
  import { chatPane } from "$lib/stores/pane.js";

  let {
    activeProfileId,
  }: {
    activeProfileId: string;
  } = $props();

  // ── Types ────────────────────────────────────────────────────────────────────

  type OtherProfile = { id: string; username: string; avatarUrl: string } | null;
  type ConversationRow = {
    id: string;
    name: string;
    profileIds: string[];
    otherProfile: OtherProfile;
  };
  type Message = {
    id: string;
    conversationId: string;
    senderId: string;
    body: string;
    createdAt: string;
  };

  // ── Conversation list ────────────────────────────────────────────────────────

  let convos = $state<ConversationRow[]>([]);
  let convosLoading = $state(false);

  async function loadConversations() {
    convosLoading = true;
    try {
      const res = await fetch(`/api/chat/conversations?profileId=${activeProfileId}`);
      if (res.ok) {
        const data = await res.json();
        convos = data.conversations;
      }
    } finally {
      convosLoading = false;
    }
  }

  // ── Message thread ───────────────────────────────────────────────────────────

  let messages = $state<Message[]>([]);
  let messagesLoading = $state(false);
  let hasNextPage = $state(false);
  let loadingMore = $state(false);
  let otherProfile = $state<OtherProfile>(null);
  let bodyInput = $state("");
  let sending = $state(false);
  let messagesEl = $state<HTMLDivElement | undefined>();
  let textareaEl = $state<HTMLTextAreaElement | undefined>();
  let es: EventSource | null = null;

  async function loadThread(conversationId: string) {
    messagesLoading = true;
    messages = [];
    otherProfile = null;
    try {
      const res = await fetch(
        `/api/chat/messages/${conversationId}?profileId=${activeProfileId}`
      );
      if (res.ok) {
        const data = await res.json();
        messages = (data.messages ?? []).reverse();
        hasNextPage = data.hasNextPage ?? false;
        scrollToBottom();
      }
    } finally {
      messagesLoading = false;
    }

    // Resolve other profile from conversation list cache
    const conv = convos.find((c) => c.id === conversationId);
    if (conv) {
      otherProfile = conv.otherProfile;
    } else {
      // Conversation opened directly (e.g. from profile page) — fetch list to get profile info
      await loadConversations();
      const found = convos.find((c) => c.id === conversationId);
      if (found) otherProfile = found.otherProfile;
    }

    openSSE(conversationId);
    focusInput();
  }

  function openSSE(conversationId: string) {
    closeSSE();
    es = new EventSource(
      `/api/chat/watch/${conversationId}?profileId=${activeProfileId}`
    );
    es.onmessage = (e) => {
      try {
        const msg: Message = JSON.parse(e.data);
        // Deduplicate in case the POST response already appended it
        if (!messages.some((m) => m.id === msg.id)) {
          messages = [...messages, msg];
          scrollToBottom();
        }
      } catch {
        // ignore malformed events
      }
    };
  }

  function closeSSE() {
    if (es) {
      es.close();
      es = null;
    }
  }

  function scrollToBottom() {
    Promise.resolve().then(() => {
      if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
    });
  }

  function focusInput() {
    Promise.resolve().then(() => textareaEl?.focus());
  }

  async function loadMore() {
    const conversationId = $chatPane?.conversationId;
    if (!conversationId || !hasNextPage || loadingMore || messages.length === 0) return;
    const oldest = messages[0];
    const oldScrollHeight = messagesEl?.scrollHeight ?? 0;
    loadingMore = true;
    try {
      const qs = new URLSearchParams({
        profileId: activeProfileId,
        cursorTime: oldest.createdAt,
        cursorId: oldest.id,
      });
      const res = await fetch(`/api/chat/messages/${conversationId}?${qs}`);
      if (res.ok) {
        const data = await res.json();
        hasNextPage = data.hasNextPage ?? false;
        const older = (data.messages ?? []).reverse();
        messages = [...older, ...messages];
        // Restore scroll so the user stays at the same visual position
        Promise.resolve().then(() => {
          if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight - oldScrollHeight;
        });
      }
    } finally {
      loadingMore = false;
    }
  }

  $effect(() => {
    const el = messagesEl;
    if (!el) return;
    function onScroll() {
      if (!el) return;
      const threshold = (el.scrollHeight - el.clientHeight) * 0.2;
      if (el.scrollTop < threshold && hasNextPage && !loadingMore) loadMore();
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  });

  async function send() {
    const conversationId = $chatPane?.conversationId;
    if (!conversationId || !bodyInput.trim() || sending) return;
    const body = bodyInput.trim();
    bodyInput = "";
    sending = true;
    try {
      const res = await fetch(`/api/chat/messages/${conversationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: activeProfileId, body }),
      });
      if (res.ok) {
        const { message } = await res.json();
        if (message && !messages.some((m) => m.id === message.id)) {
          messages = [...messages, message];
          scrollToBottom();
        }
      }
    } finally {
      sending = false;
      focusInput();
    }
  }

  // ── Reactive state transitions ───────────────────────────────────────────────

  let prevConversationId: string | null | undefined = undefined;

  $effect(() => {
    const state = $chatPane;
    if (!state) {
      closeSSE();
      return;
    }
    const cid = state.conversationId;
    if (cid !== prevConversationId) {
      prevConversationId = cid;
      if (cid === null) {
        closeSSE();
        loadConversations();
      } else {
        loadThread(cid);
      }
    }
  });

  onDestroy(closeSSE);

  // ── Helpers ──────────────────────────────────────────────────────────────────

  function openConversation(id: string) {
    chatPane.update((s: { conversationId: string | null } | null) => s ? { ...s, conversationId: id } : s);
  }

  function backToList() {
    closeSSE();
    chatPane.update((s: { conversationId: string | null } | null) => s ? { ...s, conversationId: null } : s);
  }

  function initials(username: string) {
    return username.slice(0, 2).toUpperCase();
  }

  function formatTime(iso: string) {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
</script>

{#if $chatPane?.conversationId === null}
  <!-- ── Conversation list ── -->
  <div class="pane">
    <header class="pane-header">
      <h2 class="pane-title">Messages</h2>
    </header>

    {#if convosLoading}
      <p class="status">Loading…</p>
    {:else if convos.length === 0}
      <p class="status">No conversations yet.</p>
    {:else}
      <ul class="convo-list">
        {#each convos as conv (conv.id)}
          <li>
            <button class="convo-row" onclick={() => openConversation(conv.id)}>
              <div class="avatar">
                {#if conv.otherProfile?.avatarUrl}
                  <img src={conv.otherProfile.avatarUrl} alt={conv.otherProfile.username} />
                {:else}
                  {initials(conv.otherProfile?.username ?? "?")}
                {/if}
              </div>
              <span class="convo-name">
                {conv.name || conv.otherProfile?.username || "Conversation"}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

{:else if $chatPane?.conversationId}
  <!-- ── Message thread ── -->
  <div class="pane thread">
    <header class="pane-header">
      <button class="back-btn" onclick={backToList} aria-label="Back">
        <svg viewBox="0 0 16 16" fill="currentColor" width="16" height="16">
          <path d="M10.78 3.22a.75.75 0 0 1 0 1.06L7.06 8l3.72 3.72a.75.75 0 1 1-1.06 1.06l-4.25-4.25a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0z"/>
        </svg>
      </button>
      <div class="header-profile">
        <div class="avatar avatar-sm">
          {#if otherProfile?.avatarUrl}
            <img src={otherProfile.avatarUrl} alt={otherProfile.username} />
          {:else}
            {initials(otherProfile?.username ?? "?")}
          {/if}
        </div>
        <span class="header-name">@{otherProfile?.username ?? "…"}</span>
      </div>
    </header>

    <div class="messages" bind:this={messagesEl}>
      {#if messagesLoading}
        <p class="status">Loading…</p>
      {:else}
        {#if loadingMore}
          <p class="status status-sm">Loading older messages…</p>
        {/if}
        {#each messages as msg (msg.id)}
          {@const isMine = msg.senderId === activeProfileId}
          <div class="bubble-row" class:mine={isMine}>
            <div class="msg-bubble" class:mine={isMine}>
              <p class="msg-body">{msg.body}</p>
              <!-- <span class="msg-time">{formatTime(msg.createdAt)}</span> -->
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <div class="compose">
      <textarea
        bind:this={textareaEl}
        bind:value={bodyInput}
        placeholder="Message…"
        rows="1"
        disabled={sending}
        onkeydown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
      ></textarea>
      <button class="send-btn" onclick={send} disabled={!bodyInput.trim() || sending} aria-label="Send">
        <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
          <path d="M3.105 3.105a.75.75 0 0 1 .815-.165l13.5 5.25a.75.75 0 0 1 0 1.39l-13.5 5.25a.75.75 0 0 1-1.008-.93L4.5 10 2.912 5.1a.75.75 0 0 1 .193-.995z"/>
        </svg>
      </button>
    </div>
  </div>
{/if}

<style>
  .pane {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--color-card);
  }

  .thread {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--color-card);
  }

  /* ── Header ── */
  .pane-header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-bottom: 2px solid var(--color-ink);
    background: var(--color-surface-warm);
    flex-shrink: 0;
    min-height: 3.25rem;
  }

  .pane-title {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-ink);
    margin: 0;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .back-btn {
    background: none;
    border: none;
    padding: 0.375rem;
    cursor: pointer;
    color: var(--color-ink);
    display: flex;
    align-items: center;
    border-radius: var(--radius-sm);
    transition: background 0.1s;
    flex-shrink: 0;
    margin-left: -0.25rem;
  }

  .back-btn:hover {
    background: var(--color-surface);
  }

  .header-profile {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    flex: 1;
  }

  .header-name {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ── Avatars ── */
  .avatar {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    border: 1.5px solid var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-ink);
    overflow: hidden;
    flex-shrink: 0;
  }

  .avatar-sm {
    width: 2rem;
    height: 2rem;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* ── Conversation list ── */
  .convo-list {
    list-style: none;
    margin: 0;
    padding: var(--space-2) 0;
    overflow-y: auto;
    flex: 1;
  }

  .convo-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-3) var(--space-4);
    border: none;
    border-left: 3px solid transparent;
    background: transparent;
    cursor: pointer;
    text-align: left;
    transition: background 0.1s, border-color 0.15s;
  }

  .convo-row:hover {
    background: var(--color-surface-warm);
    border-left-color: var(--color-accent);
  }

  .convo-name {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .status {
    padding: var(--space-6) var(--space-4);
    font-size: var(--text-xs);
    color: var(--color-text-muted);
    margin: 0;
    text-align: center;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .status-sm {
    padding: var(--space-2) var(--space-4);
    text-transform: none;
    letter-spacing: 0;
  }

  /* ── Messages ── */
  .messages {
    flex: 1;
    overflow-y: auto;
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .bubble-row {
    display: flex;
    justify-content: flex-start;
  }

  .bubble-row.mine {
    justify-content: flex-end;
  }

  .msg-bubble {
    max-width: 72%;
    background: var(--color-surface-warm);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    padding: var(--space-1) var(--space-3);
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .msg-bubble.mine {
    background: var(--color-accent-bg);
    border-color: var(--color-accent);
    color: var(--color-ink);
  }

  .msg-body {
    font-size: var(--text-sm);
    line-height: 1.5;
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    color: inherit;
  }

  .msg-time {
    font-size: var(--text-xs);
    opacity: 0.4;
    align-self: flex-end;
    letter-spacing: 0.03em;
  }

  /* ── Compose box ── */
  .compose {
    display: flex;
    align-items: flex-end;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-top: 2px solid var(--color-ink);
    background: var(--color-surface-warm);
    flex-shrink: 0;
  }

  .compose textarea {
    flex: 1;
    resize: none;
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    font-family: inherit;
    color: var(--color-ink);
    background: var(--color-card);
    line-height: 1.45;
    max-height: 7rem;
    overflow-y: auto;
    transition: border-color 0.15s;
  }

  .compose textarea::placeholder {
    color: var(--color-text-muted);
  }

  .compose textarea:focus {
    outline: none;
    border-color: var(--color-accent);
  }

  .send-btn {
    width: 2.25rem;
    height: 2.25rem;
    border-radius: var(--radius-sm);
    background: var(--color-ink);
    color: var(--color-bg);
    border: 1.5px solid var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    transition: opacity 0.15s;
    margin-bottom: 1px;
  }

  .send-btn:hover:not(:disabled) {
    opacity: 0.8;
  }

  .send-btn:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
</style>
