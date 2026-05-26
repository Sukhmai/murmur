<script lang="ts">
  import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
  import Icon from "@iconify/svelte";

  type PasskeyMode = "idle" | "signin" | "register";

  let passkeyMode = $state<PasskeyMode>("idle");
  let error = $state<string | null>(null);
  let loading = $state(false);

  async function handlePasskeySignin() {
    error = null;
    loading = true;
    passkeyMode = "signin";

    try {
      const beginRes = await fetch("/login/begin", { method: "POST" });
      if (!beginRes.ok) throw new Error("Failed to begin sign-in");
      const { optionsJson, sessionToken } = await beginRes.json();

      const assertion = await startAuthentication({ optionsJSON: JSON.parse(optionsJson) });

      const finishRes = await fetch("/login/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assertionJson: JSON.stringify(assertion), sessionToken }),
      });
      if (!finishRes.ok) throw new Error("Failed to complete sign-in");

      window.location.href = "/";
    } catch (e) {
      error = e instanceof Error ? e.message : "Sign-in failed";
    } finally {
      loading = false;
      passkeyMode = "idle";
    }
  }

  async function handlePasskeyRegister() {
    error = null;
    loading = true;
    passkeyMode = "register";

    try {
      const beginRes = await fetch("/register/begin", { method: "POST" });
      if (!beginRes.ok) throw new Error("Failed to begin registration");
      const { optionsJson, sessionToken } = await beginRes.json();

      const attestation = await startRegistration({ optionsJSON: JSON.parse(optionsJson) });

      const finishRes = await fetch("/register/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attestationJson: JSON.stringify(attestation), sessionToken }),
      });
      if (!finishRes.ok) throw new Error("Failed to complete registration");

      window.location.href = "/";
    } catch (e) {
      error = e instanceof Error ? e.message : "Registration failed";
    } finally {
      loading = false;
      passkeyMode = "idle";
    }
  }

  const oauthProviders = [
    { id: "google",  label: "Google",  icon: "simple-icons:google",  color: "#4285F4" },
    { id: "discord", label: "Discord", icon: "simple-icons:discord", color: "#5865F2" },
    { id: "reddit",  label: "Reddit",  icon: "simple-icons:reddit",  color: "#FF4500" },
  ] as const;
</script>

<main>
  <h1>Welcome</h1>

  <section class="passkey-section">
    <button onclick={handlePasskeySignin} disabled={loading} class="btn-primary">
      <Icon icon="ph:key-bold" width="18" />
      {passkeyMode === "signin" ? "Signing in…" : "Sign in with passkey"}
    </button>

    <button onclick={handlePasskeyRegister} disabled={loading} class="btn-secondary">
      <Icon icon="ph:key-bold" width="18" />
      {passkeyMode === "register" ? "Creating passkey…" : "Create a passkey"}
    </button>
  </section>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <div class="divider" aria-hidden="true"><span>or continue with</span></div>

  <section class="oauth-section">
    {#each oauthProviders as provider}
      <a
        href="/auth/{provider.id}"
        class="oauth-btn"
        style="--brand: {provider.color}"
      >
        <Icon icon={provider.icon} width="18" />
        {provider.label}
      </a>
    {/each}
  </section>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    gap: 0.75rem;
    font-family: sans-serif;
    padding: 2rem;
  }

  h1 {
    margin-bottom: 0.5rem;
  }

  .passkey-section,
  .oauth-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    width: 100%;
    max-width: 320px;
  }

  button,
  .oauth-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.75rem 1.25rem;
    font-size: 1rem;
    border-radius: 6px;
    cursor: pointer;
    text-decoration: none;
    box-sizing: border-box;
  }

  .btn-primary {
    background: #111;
    color: #fff;
    border: 1px solid #111;
  }

  .btn-primary:hover:not(:disabled) {
    background: #333;
  }

  .btn-secondary {
    background: transparent;
    color: #111;
    border: 1px solid #ccc;
  }

  .btn-secondary:hover:not(:disabled) {
    background: #f5f5f5;
  }

  button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .oauth-btn {
    color: #fff;
    background: var(--brand);
    border: none;
  }

  .oauth-btn:hover {
    opacity: 0.88;
  }

  .divider {
    display: flex;
    align-items: center;
    width: 100%;
    max-width: 320px;
    gap: 0.5rem;
    color: #888;
    font-size: 0.85rem;
    margin: 0.25rem 0;
  }

  .divider::before,
  .divider::after {
    content: "";
    flex: 1;
    border-top: 1px solid #ddd;
  }

  .error {
    color: #c00;
    font-size: 0.9rem;
    max-width: 320px;
    text-align: center;
  }
</style>
