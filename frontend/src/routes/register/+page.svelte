<script lang="ts">
  import { startRegistration } from "@simplewebauthn/browser";

  let error = $state<string | null>(null);
  let loading = $state(false);

  async function handleRegister() {
    error = null;
    loading = true;

    try {
      // Step 1: fetch challenge + options from the BFF
      const beginRes = await fetch("/register/begin", { method: "POST" });
      if (!beginRes.ok) throw new Error("Failed to begin registration");
      const { optionsJson, sessionToken } = await beginRes.json();

      // Step 2: trigger the browser/OS passkey UI
      const attestation = await startRegistration({ optionsJSON: JSON.parse(optionsJson) });

      // Step 3: send attestation to the BFF to verify and persist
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
    }
  }
</script>

<main>
  <h1>Create an account</h1>
  <p>No email or password required — just a passkey.</p>

  <button onclick={handleRegister} disabled={loading}>
    {loading ? "Setting up…" : "Create passkey"}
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
