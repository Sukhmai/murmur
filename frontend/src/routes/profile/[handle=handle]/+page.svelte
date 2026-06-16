<script lang="ts">
  import ProfilePageSlotMap from "$lib/components/ProfilePageSlotMap.svelte";
  import type { PageData } from "./$types.js";

  let { data }: { data: PageData } = $props();
</script>

<ProfilePageSlotMap
  profile={data.profile}
  placements={data.placements}
  isActiveProfile={data.isActiveProfile}
  activeProfileId={data.activeProfileId}
/>
