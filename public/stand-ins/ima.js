// Shuttle stand-in for the Google video ad SDK. Players wait for this script before
// they start. This one reports an empty ad break, so the video plays at once.
(() => {
  if (window.google?.ima?.VERSION) return;
  const keys = (text) => Object.freeze(Object.fromEntries(text.split(" ").map((x) => [x.split("=")[0], x.split("=")[1] || x])));
  const adEvents = keys("AD_BREAK_FETCH_ERROR=adBreakFetchError AD_BREAK_READY=adBreakReady AD_BUFFERING=adBuffering AD_CAN_PLAY=adCanPlay AD_METADATA=adMetadata AD_PROGRESS=adProgress ALL_ADS_COMPLETED=allAdsCompleted CLICK=click COMPLETE=complete CONTENT_PAUSE_REQUESTED=contentPauseRequested CONTENT_RESUME_REQUESTED=contentResumeRequested DURATION_CHANGE=durationChange EXPANDED_CHANGED=expandedChanged FIRST_QUARTILE=firstQuartile IMPRESSION=impression INTERACTION=interaction LINEAR_CHANGED=linearChanged LOADED=loaded LOG=log MIDPOINT=midpoint PAUSED=pause RESUMED=resume SKIPPABLE_STATE_CHANGED=skippableStateChanged SKIPPED=skip STARTED=start THIRD_QUARTILE=thirdQuartile USER_CLOSE=userClose VIDEO_CLICKED=videoClicked VIDEO_ICON_CLICKED=videoIconClicked VIEWABLE_IMPRESSION=viewable_impression VOLUME_CHANGED=volumeChange VOLUME_MUTED=mute");
  class Target {
    #listeners = new Map();
    addEventListener(types, listener, options, scope) {
      for (const type of [].concat(types)) {
        if (!this.#listeners.has(type)) this.#listeners.set(type, new Map());
        this.#listeners.get(type).set(listener, scope);
      }
    }
    removeEventListener(types, listener) { for (const type of [].concat(types)) this.#listeners.get(type)?.delete(listener); }
    dispatchEvent(event) {
      for (const [listener, scope] of this.#listeners.get(event.type) || [])
        try { typeof listener === "function" ? listener.call(scope || this, event) : listener.handleEvent(event); } catch (error) { console.error(error); }
    }
  }
  class AdError {
    constructor(type = "adLoadError", code = 1009, message = "No ads") { this.type = type; this.errorCode = code; this.message = message; }
    getErrorCode() { return this.errorCode; } getInnerError() { return null; } getMessage() { return this.message; }
    getType() { return this.type; } getVastErrorCode() { return 303; } toString() { return "AdError " + this.errorCode + ": " + this.message; }
    static ErrorCode = {}; static Type = keys("AD_LOAD=adLoadError AD_PLAY=adPlayError");
  }
  class Ad {
    constructor() {
      const empty = (value, names) => { for (const name of names.split(" ")) this[name] = () => value; };
      empty("", "getAdId getAdSystem getAdvertiserName getContentType getCreativeAdId getCreativeId getDealId getDescription getMediaUrl getSurveyUrl getTitle getTraffickingParametersString getUniversalAdIdRegistry getUniversalAdIdValue");
      empty(0, "getDuration getHeight getMinSuggestedDuration getVastMediaBitrate getVastMediaHeight getVastMediaWidth getWidth");
      empty(-1, "getSkipTimeOffset");
      empty(false, "isSkippable isUiDisabled");
      empty(true, "isLinear");
    }
    getAdPodInfo() { return { getAdPosition: () => 1, getIsBumper: () => false, getMaxDuration: () => -1, getPodIndex: () => 0, getTimeOffset: () => 0, getTotalAds: () => 1 }; }
    getCompanionAds() { return []; } getTraffickingParameters() { return {}; } getUiElements() { return []; } getUniversalAdIds() { return []; }
    getWrapperAdIds() { return []; } getWrapperAdSystems() { return []; } getWrapperCreativeIds() { return []; }
  }
  class AdEvent { constructor(type, ad) { this.type = type; this.ad = ad; } getAd() { return this.ad; } getAdData() { return {}; } static Type = adEvents; }
  class AdErrorEvent { constructor(error = new AdError()) { this.type = "adError"; this.error = error; } getError() { return this.error; } getUserRequestContext() { return {}; } static Type = keys("AD_ERROR=adError"); }
  class AdsManager extends Target {
    #volume = 1; #done = false;
    #finish(types) { const ad = new Ad(); if (!this.#done) { this.#done = true; setTimeout(() => { for (const type of types) this.dispatchEvent(new AdEvent(type, ad)); }); } }
    init() {} collapse() {} configureAdsManager() {} destroy() {} discardAdBreak() {} expand() {} focus() {} pause() {} resize() {} resume() {} updateAdsRenderingSettings() {} clicked() {}
    start() { this.#finish(["contentResumeRequested", "allAdsCompleted"]); }
    skip() { this.start(); } stop() { this.start(); }
    getAdSkippableState() { return false; } getCuePoints() { return []; } getCurrentAd() { return null; } getRemainingTime() { return 0; }
    getVolume() { return this.#volume; } setVolume(value) { this.#volume = value; } isCustomClickTrackingUsed() { return false; } isCustomPlaybackUsed() { return false; }
  }
  class AdsManagerLoadedEvent { constructor(manager, context) { this.type = "adsManagerLoaded"; this.manager = manager; this.context = context; } getAdsManager() { return this.manager; } getUserRequestContext() { return this.context || {}; } static Type = keys("ADS_MANAGER_LOADED=adsManagerLoaded"); }
  class ImaSdkSettings {
    constructor() {
      const saved = {};
      for (const [name, first] of Object.entries({ AutoPlayAdBreaks: true, CompanionBackfill: "always", CookiesEnabled: true, DisableCustomPlaybackForIOS10Plus: false, FeatureFlags: {}, Locale: "", NumRedirects: 4, PlayerType: "", PlayerVersion: "", Ppid: "", SessionId: "", VpaidMode: 0, VpaidAllowed: true })) {
        saved[name] = first;
        this["get" + name] = () => saved[name];
        this["set" + name] = (value) => { saved[name] = value; };
      }
      this.isCookiesEnabled = () => saved.CookiesEnabled; this.isAutoPlayAdBreaks = () => saved.AutoPlayAdBreaks;
    }
    static CompanionBackfillMode = keys("ALWAYS=always ON_MASTER_AD=on_master_ad"); static VpaidMode = { DISABLED: 0, ENABLED: 1, INSECURE: 2 };
  }
  class AdsLoader extends Target {
    #settings = new ImaSdkSettings();
    constructor(container) { super(); this.container = container; }
    contentComplete() {} destroy() {} getSettings() { return this.#settings; } getVersion() { return ima.VERSION; }
    requestAds(request, context) { setTimeout(() => this.dispatchEvent(new AdsManagerLoadedEvent(new AdsManager(), context))); }
  }
  const ima = {
    AdCuePoints: { PREROLL: 0, POSTROLL: -1 }, AdDisplayContainer: class { constructor(element) { this.element = element; } destroy() {} initialize() {} },
    AdError, AdErrorEvent, AdEvent, AdsLoader, AdsManager, AdsManagerLoadedEvent, ImaSdkSettings,
    AdsRenderingSettings: class {}, AdsRequest: class { setAdWillAutoPlay() {} setAdWillPlayMuted() {} setContinuousPlayback() {} },
    CompanionAdSelectionSettings: Object.assign(class {}, { CreativeType: keys("ALL=All FLASH=Flash IMAGE=Image"), ResourceType: keys("ALL=All HTML=Html IFRAME=IFrame STATIC=Static"), SizeCriteria: keys("IGNORE=IgnoreSize SELECT_EXACT_MATCH=SelectExactMatch SELECT_NEAR_MATCH=SelectNearMatch") }),
    OmidAccessMode: keys("DOMAIN=domain FULL=full LIMITED=limited"), OmidVerificationVendor: { OTHER: 1, GOOGLE: 9 }, UiElements: keys("AD_ATTRIBUTION=adAttribution COUNTDOWN=countdown"),
    ViewMode: keys("FULLSCREEN=fullscreen NORMAL=normal"), VERSION: "3.0.0", settings: new ImaSdkSettings(),
  };
  window.google = window.google || {};
  window.google.ima = ima;
})();
