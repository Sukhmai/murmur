<script lang="ts">
  import favicon from "$lib/assets/favicon.svg";
  import ProfileSwitcher from "$lib/components/ProfileSwitcher.svelte";

  let { children, data } = $props();
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

{#if data.profiles.length > 0}
  <ProfileSwitcher profiles={data.profiles} activeProfileId={data.activeProfileId} />
{/if}
