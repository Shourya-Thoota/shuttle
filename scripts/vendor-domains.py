"""Select service-specific third-party ad and telemetry hosts from HaGeZi NORMAL."""
import json
import re
import urllib.request
from pathlib import Path

revision = "65d45b0657b6f1a555f69272a385eb1b804cb527"
source = f"https://raw.githubusercontent.com/hagezi/dns-blocklists/{revision}/wildcard/multi.txt"
# Dedicated services. Applying rules only to third-party resources preserves visits to their sites.
ads = set("adcolony.com ads-twitter.com samsungads.com googlesyndication.com googleadservices.com media.net unityads.unity3d.com ads.oppomobile.com ads.unity3d.com gemini.yahoo.com business-api.tiktok.com pubmatic.com casalemedia.com openx.net smartadserver.com rubiconproject.com adsrvr.org adnxs.com adform.net adtelligent.com bidmachine.io bidr.io adzerk.net criteo.net doubleverify.com adsafeprotected.com tremorhub.com yieldmo.com stickyadstv.com sharethrough.com indexexchange.com advertising.com adition.com lijit.com pubnative.net spotxchange.com fwmrm.net sonobi.com gumgum.com 3lift.com teads.tv".split())
analytics = set("hotjar.com hotjar.io google-analytics.com googleanalytics.com mouseflow.com luckyorange.com luckyorange.net freshmarketer.com 2o7.net omtrdc.net scorecardresearch.com quantserve.com mathtag.com id5-sync.com bidswitch.net crwdcntrl.net rlcdn.com everesttech.net clarity.ms heapanalytics.com fullstory.com bluekai.com demdex.net agkn.com nr-data.net pippio.com".split())
vendors = set("amazonaws.com google.com doubleclick.net yahoo.com yahooinc.com yandex.net yandex.ru linkedin.com byteoversea.com tiktok.com reddit.com redditmedia.com twitter.com pinterest.com youtube.com facebook.com oppomobile.com realmemobile.com realme.com miui.com xiaomi.com apple.com mzstatic.com icloud.com hicloud.com samsung.com samsunghealthcn.com oneplus.cn wp.com".split())
adlabel = re.compile(r"(?:^|[.-])(?:ads?\d*|adx|adsfs|adservice[s]?|adtago|adfstat|adtech|adfox|offerwall|partnerads|iadsdk)(?:[.-]|$)")
metric = re.compile(r"(?:^|[.-])(?:analytics(?:engine)?|log(?:ser|bak|service\d*)?|metrics\d*|[ns]metrics|mistat|events\d*|pixel|trk|tracking|stats|click|metrika|appmetrica|udcm)(?:[.-]|$)")
def inside(host, zones):
    return any(host == z or host.endswith("." + z) for z in zones)
# High-specificity labels on hosts already present in the upstream blocklist.
ad_service = re.compile(r"(?:^|[.-])(?:adserver[s0-9]*|adserving|adservice[s]?|adnetwork|adexchange|advertising|adtech|programmatic|adtracking|adclick|adverts|adunit|adbroker|prebid|headerbid|bidder|adnetwork|bidswitch|adform|adserv|admob|adclicks|adtraffic|adexchange|advertisements|adsystem|adsyndication|ads|rtb)(?:[.-]|$)")
track_service = re.compile(r"(?:^|[.-])(?:analytics|tracking|telemetry|trackers?|metrics|fingerprint|clickstream|pixel|sessionreplay|clicktrack|impression|impressions|admetrics|telemetrics|trackingpixel|statcounter|webanalytics|collectors?|track\d+|pixels|beacons?)(?:[.-]|$)")
groups = {"ads": [], "trackers": []}
for host in sorted(set(urllib.request.urlopen(source,timeout=45).read().decode().splitlines())):
    host = host.removeprefix("*.")
    if not re.fullmatch(r"[a-z0-9.-]+\.[a-z]+",host): continue
    if inside(host,ads): category="ads"
    elif inside(host,analytics): category="trackers"
    elif inside(host,vendors):
        if adlabel.search(host) or host.endswith(".doubleclick.net"): category="ads"
        elif metric.search(host): category="trackers"
        else: continue
    elif ad_service.search(host): category="ads"
    elif track_service.search(host): category="trackers"
    else: continue
    groups[category].append(host)
if not all(10 < len(hosts) < 50000 for hosts in groups.values()):
    raise ValueError("Unexpected coverage")
Path("filters/vendor-domains.json").write_text(json.dumps(groups,indent=2)+"\n")
