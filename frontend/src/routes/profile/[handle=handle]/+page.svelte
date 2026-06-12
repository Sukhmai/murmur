<script lang="ts">
  import ProfilePageMolecule from "$lib/components/ProfilePageMolecule.svelte";
  import type { PageData } from "./$types.js";

  let { data }: { data: PageData } = $props();
</script>

<ProfilePageMolecule
  profile={data.profile}
  molecules={data.molecules}
  hasNextPage={data.hasNextPage}
  isActiveProfile={data.isActiveProfile}
  activeProfileId={data.activeProfileId}
/>
