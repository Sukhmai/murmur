<script lang="ts">
  import ProfileHeader from "$lib/components/ProfileHeader.svelte";
  import SlotMap from "$lib/components/SlotMap.svelte";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";
  import type { Placement } from "$lib/gen/map/v1/map_pb.js";

  let {
    profile,
    placements,
    isActiveProfile,
    activeProfileId = null,
  }: {
    profile: Profile;
    placements: Placement[];
    isActiveProfile: boolean;
    activeProfileId?: string | null;
  } = $props();
</script>

<main>
  <ProfileHeader {profile} {isActiveProfile} {activeProfileId} />
  {#key profile.id}
    <SlotMap profileId={profile.id} {placements} editable={isActiveProfile} />
  {/key}
</main>

<style>
  main {
    height: 100dvh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    padding: var(--space-8) var(--space-6) 6rem;
  }
</style>
