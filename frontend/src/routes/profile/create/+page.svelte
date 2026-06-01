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
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    padding: 2rem;
    font-family: sans-serif;
  }

  h1 {
    margin-bottom: 1.5rem;
  }

  form {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    width: 100%;
    max-width: 360px;
  }

  .avatar-label {
    cursor: pointer;
    display: block;
  }

  .avatar-preview {
    width: 88px;
    height: 88px;
    border-radius: 50%;
    object-fit: cover;
    border: 2px solid #ddd;
  }

  .avatar-placeholder {
    width: 88px;
    height: 88px;
    border-radius: 50%;
    border: 2px dashed #ccc;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.75rem;
    color: #aaa;
    background: #f9f9f9;
  }

  .avatar-label:hover .avatar-placeholder {
    border-color: #999;
    color: #666;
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
    gap: 0.35rem;
    width: 100%;
    font-size: 0.95rem;
  }

  .field span {
    font-weight: 500;
  }

  .field em {
    font-weight: 400;
    color: #888;
    font-style: normal;
    font-size: 0.85rem;
  }

  input[type="text"],
  textarea {
    width: 100%;
    padding: 0.6rem 0.75rem;
    font-size: 1rem;
    border: 1px solid #ccc;
    border-radius: 6px;
    box-sizing: border-box;
    font-family: inherit;
    resize: vertical;
  }

  input[type="text"]:focus,
  textarea:focus {
    outline: none;
    border-color: #111;
  }

  button[type="submit"] {
    width: 100%;
    padding: 0.75rem;
    font-size: 1rem;
    background: #111;
    color: #fff;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    margin-top: 0.5rem;
  }

  button[type="submit"]:hover:not(:disabled) {
    background: #333;
  }

  button[type="submit"]:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .status {
    font-size: 0.875rem;
    color: #555;
  }

  .error {
    font-size: 0.875rem;
    color: #c00;
    width: 100%;
    text-align: center;
  }
</style>
