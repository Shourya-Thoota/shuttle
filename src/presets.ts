export const sites=[
 ["youtube","youtube.com","YouTube","Skips eligible player ads and hides promoted shelves","ytd-ad-slot-renderer, ytd-promoted-video-renderer, ytd-display-ad-renderer"],
 ["twitch","twitch.tv","Twitch","Hides display ads outside the live stream","[data-a-target=display-ad], [data-test-selector=ad-banner]"],
 ["reddit","reddit.com","Reddit","Removes promoted posts in the feed","shreddit-ad-post, shreddit-post[is-promoted=true], [data-testid=promoted-post]"],
 ["instagram","instagram.com","Instagram","Filters labeled sponsored posts","article:has(a[href*='/ads/about/']),article:has([aria-label=Sponsored])"],
 ["facebook","facebook.com","Facebook","Hides sponsored feed units","[role=article]:has(a[href*='/ads/why_am_i_seeing_this_ad']), [role=article]:has(a[aria-label=Sponsored])"],
 ["x","x.com","X","Removes labeled promoted tweets","article[data-testid=tweet]:has([data-testid=placementTracking]),[data-testid=cellInnerDiv]:has([data-testid=promotedIndicator])"],
 ["spotify","open.spotify.com","Spotify","Hides web player ad banners","[data-testid=ad-slot], [data-testid=leaderboard-ad]"]
] as const;
export function presetFor(h:string){return sites.find(([key,d])=>h===d||h.endsWith("."+d)||key==="youtube"&&/(^|[.])youtube-nocookie[.]com$/.test(h))}
