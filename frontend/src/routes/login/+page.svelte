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

      window.location.href = "/profile/me";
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

      window.location.href = "/profile/create";
    } catch (e) {
      error = e instanceof Error ? e.message : "Registration failed";
    } finally {
      loading = false;
      passkeyMode = "idle";
    }
  }

</script>

<main>
  <div class="card">
    <h1>Welcome</h1>

    <section class="action-section">
    <button onclick={handlePasskeySignin} disabled={loading} class="btn-primary">
      <Icon icon="ph:key-bold" width="18" />
      {passkeyMode === "signin" ? "Signing in…" : "Sign in with passkey"}
    </button>

    <button onclick={handlePasskeyRegister} disabled={loading} class="btn-secondary">
      <Icon icon="ph:key-bold" width="18" />
      {passkeyMode === "register" ? "Creating passkey…" : "Create a passkey"}
    </button>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}

    <div class="divider" aria-hidden="true"><span>or</span></div>

    <a href="/auth/google" class="btn-secondary">
      <Icon icon="simple-icons:google" width="16" />
      Continue with Google
    </a>
    </section>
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
  }

  .action-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: 100%;
  }

  .btn-primary,
  .btn-secondary {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    width: 100%;
    padding: var(--space-3) var(--space-4);
    font-size: var(--text-sm);
    font-weight: 600;
    font-family: inherit;
    border-radius: var(--radius-sm);
    cursor: pointer;
    text-decoration: none;
    box-sizing: border-box;
    transition: opacity 0.15s, background 0.15s;
  }

  .btn-primary {
    background: var(--color-ink);
    color: var(--color-bg);
    border: 1.5px solid var(--color-ink);
  }

  .btn-primary:hover:not(:disabled) {
    opacity: 0.85;
  }

  .btn-secondary {
    background: var(--color-card);
    color: var(--color-ink);
    border: 1.5px solid var(--color-ink);
  }

  .btn-secondary:hover:not(:disabled) {
    background: var(--color-surface);
  }

  button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .divider {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin: var(--space-1) 0;
  }

  .divider::before,
  .divider::after {
    content: "";
    flex: 1;
    border-top: 1.5px solid var(--color-ink);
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
