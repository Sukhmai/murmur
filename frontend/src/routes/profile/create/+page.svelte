<script lang="ts">
  import { enhance } from "$app/forms";
  import type { ActionData } from "./$types.js";

  let { form }: { form: ActionData } = $props();

  let avatarUrl = $state("");
  let avatarPreview = $state("");
  let uploading = $state(false);
  let uploadError = $state<string | null>(null);

  async function handleFileChange(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    uploading = true;
    uploadError = null;

    try {
      const urlRes = await fetch("/api/images/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type }),
      });
      if (!urlRes.ok) throw new Error("Could not get upload URL");
      const { uploadURL, imageUrl } = await urlRes.json() as { uploadURL: string; imageUrl: string };

      const uploadRes = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadRes.ok) throw new Error("Upload failed");

      avatarUrl = imageUrl;
      avatarPreview = URL.createObjectURL(file);
    } catch (err) {
      uploadError = err instanceof Error ? err.message : "Upload failed";
    } finally {
      uploading = false;
    }
  }
</script>

<main>
  <div class="card">
    <h1>Create your profile</h1>

  <form method="POST" use:enhance>
    <label class="avatar-label" aria-label="Upload avatar photo">
      {#if avatarPreview}
        <img src={avatarPreview} alt="Avatar preview" class="avatar-preview" />
      {:else}
        <div class="avatar-placeholder" aria-hidden="true">+</div>
      {/if}
      <input
        type="file"
        accept="image/*"
        class="sr-only"
        onchange={handleFileChange}
        disabled={uploading}
      />
      <input type="hidden" name="avatarUrl" value={avatarUrl} />
    </label>

    {#if uploading}
      <p class="status">Uploading photo…</p>
    {/if}
    {#if uploadError}
      <p class="error" role="alert">{uploadError}</p>
    {/if}

    <label class="field">
      <span>Username</span>
      <input type="text" name="username" required autocomplete="off" />
    </label>

    <label class="field">
      <span>Bio <em>(optional)</em></span>
      <textarea name="bio" rows="3" placeholder="Tell us about yourself"></textarea>
    </label>

    {#if form?.error}
      <p class="error" role="alert">{form.error}</p>
    {/if}

    <button type="submit" disabled={uploading}>
      {uploading ? "Uploading…" : "Create profile"}
    </button>
  </form>
  </div>
</main>

<style>
  main {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    font-family: var(--font-sans);
    padding: var(--space-8);
    background: var(--color-bg);
  }

  .card {
    background: var(--color-surface-warm);
    border: 2px solid var(--color-ink);
    border-radius: var(--radius-md);
    padding: var(--space-8);
    width: 100%;
    max-width: 360px;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  h1 {
    font-size: var(--text-xl);
    font-weight: 700;
    color: var(--color-ink);
    margin: 0;
    letter-spacing: -0.01em;
    text-align: center;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: 100%;
  }

  .avatar-label {
    cursor: pointer;
    display: block;
    align-self: center;
  }

  .avatar-preview {
    width: 5rem;
    height: 5rem;
    border-radius: var(--radius-sm);
    object-fit: cover;
    border: 2px solid var(--color-ink);
    display: block;
  }

  .avatar-placeholder {
    width: 5rem;
    height: 5rem;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--color-text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-xl);
    color: var(--color-text-muted);
    background: var(--color-card);
    transition: border-color 0.15s, color 0.15s;
  }

  .avatar-label:hover .avatar-placeholder {
    border-color: var(--color-ink);
    color: var(--color-ink);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    width: 100%;
  }

  .field span {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-ink);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .field em {
    font-weight: 600;
    color: var(--color-text-muted);
    font-style: normal;
  }

  input[type="text"],
  textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    box-sizing: border-box;
    font-family: inherit;
    color: var(--color-ink);
    background: var(--color-card);
    resize: vertical;
    transition: border-color 0.15s;
  }

  input[type="text"]:focus,
  textarea:focus {
    outline: none;
    border-color: var(--color-accent);
  }

  button[type="submit"] {
    width: 100%;
    padding: var(--space-3) var(--space-4);
    font-size: var(--text-sm);
    font-weight: 600;
    font-family: inherit;
    background: var(--color-ink);
    color: var(--color-bg);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: opacity 0.15s;
    margin-top: var(--space-1);
  }

  button[type="submit"]:hover:not(:disabled) {
    opacity: 0.85;
  }

  button[type="submit"]:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .status {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .error {
    font-size: var(--text-xs);
    color: var(--color-ink);
    text-align: center;
    padding: var(--space-2) var(--space-3);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
  }
</style>
