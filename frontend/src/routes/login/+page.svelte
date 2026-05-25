<script lang="ts">
  import { startAuthentication } from "@simplewebauthn/browser";

  let error = $state<string | null>(null);
  let loading = $state(false);

  async function handleLogin() {
    error = null;
    loading = true;

    try {
      // Step 1: fetch challenge + options from the BFF
      const beginRes = await fetch("/login/begin", { method: "POST" });
      if (!beginRes.ok) throw new Error("Failed to begin login");
      const { optionsJson, sessionToken } = await beginRes.json();

      // Step 2: trigger the browser/OS passkey UI
      const assertion = await startAuthentication({ optionsJSON: JSON.parse(optionsJson) });

      // Step 3: send assertion to the BFF to verify and persist the session
      const finishRes = await fetch("/login/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assertionJson: JSON.stringify(assertion), sessionToken }),
      });
      if (!finishRes.ok) throw new Error("Failed to complete login");

      window.location.href = "/";
    } catch (e) {
      error = e instanceof Error ? e.message : "Login failed";
    } finally {
      loading = false;
    }
  }
</script>

<main>
  <h1>Welcome back</h1>
  <p>Sign in with your passkey.</p>

  <button onclick={handleLogin} disabled={loading}>
    {loading ? "Signing in…" : "Sign in with passkey"}
  </button>

  {#if error}
    <p class="error">{error}</p>
  {/if}
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    gap: 1rem;
    font-family: sans-serif;
  }

  button {
    padding: 0.75rem 1.5rem;
    font-size: 1rem;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .error {
    color: red;
  }
</style>
