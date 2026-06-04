<script lang="ts">
  import ProfilePage from "$lib/components/ProfilePage.svelte";
  import type { PageData } from "./$types.js";

  let { data }: { data: PageData } = $props();
</script>

<ProfilePage
  profile={data.profile}
  atoms={data.atoms}
  isOwner={data.isOwner}
  isActiveProfile={data.isActiveProfile}
  activeProfileId={data.activeProfileId}
/>
