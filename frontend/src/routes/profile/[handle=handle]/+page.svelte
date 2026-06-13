<script lang="ts">
  import { VARIANT_COMPONENTS } from "$lib/profile/variantComponents.js";
  import type { PageData } from "./$types.js";

  let { data }: { data: PageData } = $props();

  const Variant = $derived(VARIANT_COMPONENTS[data.variant]);
</script>

<Variant
  profile={data.profile}
  molecules={data.molecules}
  atoms={data.atoms}
  placements={data.placements}
  hasNextPage={data.hasNextPage}
  isActiveProfile={data.isActiveProfile}
  activeProfileId={data.activeProfileId}
  isOwner={data.isOwner}
/>
