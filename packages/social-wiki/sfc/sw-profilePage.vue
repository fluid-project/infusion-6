<script>
"use strict";

// A social.wiki profile page. Each referent in Graffiti is held as a declarative query - see sw.graffiti.query
// - and what it selects is rendered. The owner's DID is `owner`, which the real page holds literally
fluid.def("sw.profilePage", {
    $layers: "fluid.component",
    // The page's owner's DID, read from the page's material <script type="application/json" id="sw-owner"> - so that a
    // copy of the page is made someone else's by that one line of data, rather than by any code
    // The page's owner - whose profile it shows, and who may edit it live: the account named by the page's address, as
    // the shared site MyPage is addressed for each, e.g. mypage?/alice.graffiti.actor, or else the one written in it
    writtenOwner: "$compute:sw.profilePage.readOwner()",
    owner: "$compute:sw.profilePage.chooseOwner({self}.writtenOwner, {self}.sessionActor)",
    // A link to the signed-in visitor's own page, by MyPage's convention, offered whilst they view another's
    myHandle: "$compute:sw.profilePage.handleOf({self}.connection, {self}.sessionActor)",
    myPageHref: "$compute:sw.profilePage.friendPageHref({self}.myHandle)",
    showMyPage: "$compute:sw.profilePage.showMyPage({self}.sessionActor, {self}.owner, {self}.myHandle)",
    // The connection is state in the world, bound once for the life of the page - see sw.graffiti.connect
    connection: {$bindable: {bind: "sw.graffiti.connect()", onceOnly: true}},
    session: "$compute:sw.graffiti.session({self}.connection)",
    // The actor signed in, or null
    sessionActor: "$compute:sw.profilePage.actorOf({self}.session)",
    // Whether it is known that no one is signed in here - whereupon the page offers to sign in, whatever widgets it holds,
    // since signing in is otherwise offered only by the guestbook's. A session is granted to the page's own permission
    // scope, which social.wiki derives from its frame - in the Edit lens, a fresh scope each time the lens is loaded, so
    // that the page is signed out there whenever it is entered. It must ask for itself: signing in the lens around it
    // would sign in the lens's scope, not the page's
    signedOut: "$compute:sw.profilePage.isNull({self}.session)",
    handle: "$compute:sw.graffiti.handle({self}.connection, {self}.owner)",
    atHandle: "$compute:sw.profilePage.atHandle({self}.handle)",
    messageHref: "$compute:sw.profilePage.messageHref({self}.owner)",
    ownerChannels: "$compute:sw.profilePage.channelsOf({self}.owner)",

    // The owner's profile - their newest profile object describing themselves
    profileSchema: "$compute:sw.profilePage.profileSchema({self}.owner)",
    profileQuery: {
        channels: "{self}.ownerChannels",
        schema: "{self}.profileSchema",
        where: {
            own: {path: "actor", equals: "{self}.owner"},
            describesOwner: {path: "value.describes", equals: "{self}.owner"}
        },
        select: "newest"
    },
    // The owner's profile's value, as shown - what was written, until it is committed - see graffiti below
    profile: "{self}.graffiti.profile",
    displayName: "$compute:sw.profilePage.displayName({self}.profile)",
    pictureAlt: "$compute:sw.profilePage.pictureAlt({self}.displayName)",
    // The picture as the profile names it - a media URL, or a Blob just dropped - apart from the rest of the profile,
    // so that an edit of its name or bio, which leaves it as it stands, fetches it no more, nor shows it pending
    pictureRef: "$compute:sw.profilePage.pictureRef({self}.profile)",
    picture: "$compute:sw.profilePage.picture({self}.connection, {self}.pictureRef)",
    bioHtml: "$compute:sw.profilePage.renderBio({self}.profile)",
    setBio: "$method:sw.profilePage.setBio({self}, {self}.profile, {0})",
    dropIntoBlocks: "$method:sw.profilePage.dropIntoBlocks({self}.connection, {self}.session, {0})",

    // The owner's top friends - their newest list of them, and the newest profile of each friend
    connectionsSchema: "$compute:sw.profilePage.connectionsSchema({self}.owner)",
    connectionsQuery: {
        channels: "{self}.ownerChannels",
        schema: "{self}.connectionsSchema",
        where: {
            own: {path: "actor", equals: "{self}.owner"}
        },
        select: "newest"
    },
    connectionsResult: "$compute:sw.graffiti.query({self}.connection, {self}.connectionsQuery, {self}.session)",
    connections: "$compute:sw.profilePage.connectionsOf({self}.connectionsResult)",
    hasFriends: "$compute:sw.profilePage.isNonEmpty({self}.connections)",
    friendProfileSchema: "$compute:sw.profilePage.profileSchema()",
    friendProfilesQuery: {
        channels: "{self}.connections",
        schema: "{self}.friendProfileSchema",
        where: {
            friend: {path: "actor", in: "{self}.connections"}
        }
    },
    friendProfilesResult: "$compute:sw.graffiti.query({self}.connection, {self}.friendProfilesQuery, {self}.session)",
    friendProfiles: "$compute:sw.profilePage.newestSelfDescribed({self}.friendProfilesResult)",

    // The owner's mixtapes, newest first
    mixtapeChannels: "$compute:sw.profilePage.mixtapeChannels({self}.owner)",
    mixtapeSchema: "$compute:sw.profilePage.mixtapeSchema({self}.owner)",
    mixtapesQuery: {
        channels: "{self}.mixtapeChannels",
        schema: "{self}.mixtapeSchema",
        where: {
            own: {path: "actor", equals: "{self}.owner"},
            forOwner: {path: "value.mixtape account", equals: "{self}.owner"}
        }
    },
    mixtapesResult: "$compute:sw.graffiti.query({self}.connection, {self}.mixtapesQuery, {self}.session)",
    mixtapes: "{self}.mixtapesResult.selected",
    hasMixtapes: "$compute:sw.profilePage.isNonEmpty({self}.mixtapes)",

    // The guestbook - notes left by anyone, newest first, the 25 newest shown
    guestbookSchema: "$compute:sw.profilePage.guestbookSchema({self}.owner)",
    guestbookQuery: {
        channels: "{self}.ownerChannels",
        schema: "{self}.guestbookSchema",
        where: {
            forOwner: {path: "value.guestbook account", equals: "{self}.owner"}
        },
        limit: 25
    },
    guestbook: "{self}.graffiti.guestbook",
    hasEntries: "$compute:sw.profilePage.isNonEmpty({self}.guestbook)",
    message: "",
    signGuestbook: "$method:sw.profilePage.signGuestbook({self})",
    login: "$method:sw.profilePage.login({self})",

    // The visitor's Trust in the owner - held in the visitor's own channel
    trustChannels: "$compute:sw.profilePage.channelsOf({self}.sessionActor)",
    trustSchema: "$compute:sw.profilePage.trustSchema({self}.owner)",
    trustQuery: {
        channels: "{self}.trustChannels",
        schema: "{self}.trustSchema",
        where: {
            author: {path: "actor", equals: "{self}.sessionActor"},
            forOwner: {path: "value.account", equals: "{self}.owner"}
        }
    },
    // The value of the object posted to trust the owner
    trustValue: {activity: "Trust", account: "{self}.owner"},
    trusted: "{self}.graffiti.trust",
    trustLabel: "$compute:sw.profilePage.trustLabel({self}.trusted)",
    // Who the visitor is, and what they trust, are arguments - a click whilst they are pending, e.g. as the
    // page turns over, is acted on once they are known
    toggleTrust: "$method:sw.profilePage.toggleTrust({self}, {self}.session, {self}.trusted)",
    // Disabled until it can be acted on, as the original disables it - whilst the session is unknown, or
    // whilst signed in, whilst the visitor's trust is first pending. Not whilst a write is in flight, since
    // a write is shown at once - see graffiti below. Free, so that it is computed whilst what it depends on
    // is pending - an attribute bound to an unavailable value is removed
    trustDisabled: {
        $compute: {
            func: "sw.profilePage.trustDisabled",
            args: ["{self}.session", "{self}.graffitiRemote.trust"],
            isFree: true
        }
    },

    // Editing the profile, by its owner - each edit shown at once, and committed after a moment's idleness
    isOwner: "$compute:sw.profilePage.isOwner({self}.sessionActor, {self}.owner)",
    editing: false,
    dragOver: false,
    // A signed-in visitor who is not the page's owner may adopt it - make a copy of it their own - see
    // sw.profilePage.adopt. Free, so that it is false whilst the session is unknown, rather than unavailable
    // The page's text, rebuilt as it is edited, sent to social.wiki's Edit lens, should it be previewed there, as the
    // event sw-infusion-live-source {html} - which a lens offering live editing takes as its draft, so that it is kept
    // on refreshing the preview, and published by the lens's Publish. Anywhere else the event goes unheard
    sendLiveSource: {
        $effect: {
            func: "sw.profilePage.sendLiveSource",
            args: ["{self}.materials", "{self}.sfcEdits", "{self}.pageRevision", "{self}.editing"],
            debounce: 800
        }
    },
    // The layers of a widget dropped or pasted into the page, e.g. from a tldraw arena or another page, announced by the
    // block editor as "fluid-block-edit-files", are added to the page as SFCs of its own, so that the page holds them
    // once published, as it holds those the assistant defines
    droppedLayers: {
        $bindable: {
            bind: "sw.profilePage.bindDroppedLayers({self})",
            unbind: "sw.profilePage.unbindDroppedLayers({boundValue})",
            onceOnly: true
        }
    },
    // Undo and redo, through Infusion's history of the page - fluid.history.live, recording each write to the live
    // state of its components, e.g. its layout, a widget's own state or the profile, and fluid.history.definitions,
    // recording each redefinition of a layer, e.g. an SFC edited - by Ctrl-Z and Ctrl-Y (Cmd on macOS), and with Shift
    // for layers, as in Infusion's tldraw arena, and from the editing toolbar
    historyKeys: {
        $bindable: {
            bind: "sw.profilePage.bindHistoryKeys({self})",
            unbind: "sw.profilePage.unbindHistoryKeys({boundValue})",
            onceOnly: true
        }
    },
    canUndo: {$compute: {func: "sw.profilePage.canStep", args: ["live", "back"]}},
    canRedo: {$compute: {func: "sw.profilePage.canStep", args: ["live", "forward"]}},
    cannotUndo: "$compute:sw.profilePage.not({self}.canUndo)",
    cannotRedo: "$compute:sw.profilePage.not({self}.canRedo)",
    undo: {$method: {func: "sw.profilePage.stepHistory", args: ["live", "back"]}},
    redo: {$method: {func: "sw.profilePage.stepHistory", args: ["live", "forward"]}},
    // The profile, as edited, committed - see sw.graffiti.requestCommit
    commitProfile: "$method:sw.profilePage.commitProfile({self})",
    finishEdit: "$method:sw.profilePage.finishEdit({self})",
    // An edit not yet committed is committed should the page be hidden or left, e.g. its tab closed, mid-edit
    commitOnHide: {
        $bindable: {
            bind: "sw.profilePage.bindCommitOnHide({self})",
            unbind: "sw.profilePage.unbindCommitOnHide({boundValue})",
            onceOnly: true
        }
    },
    canAdopt: {
        $compute: {
            func: "sw.profilePage.canAdopt",
            args: ["{self}.sessionActor", "{self}.owner"],
            isFree: true
        }
    },
    adopt: "$method:sw.profilePage.adopt({self}.sessionActor)",
    // The page is edited live whilst it is previewed in social.wiki's Edit lens to its owner, signed in - see
    // sw.profilePage.mayEdit. Free, so that it is false whilst the session or the profile is unknown
    mayEdit: {
        $compute: {
            func: "sw.profilePage.mayEdit",
            args: ["{self}.isOwner", "{self}.graffitiRemote.profile"],
            isFree: true
        }
    },
    editInLens: "$effect:sw.profilePage.editInLens({self}, {self}.mayEdit, {self}.isOwner, {self}.editing)",
    startEdit: "$method:sw.profilePage.startEdit({self}, {self}.profile)",
    dragEnter: "$method:sw.profilePage.dragEnter({self})",
    dragLeave: "$method:sw.profilePage.dragLeave({self})",
    // The profile as it stands is an argument of each method writing it, so that one invoked whilst it is
    // pending, e.g. as the page turns over, acts once it is known
    dropPicture: "$method:sw.profilePage.dropPicture({self}, {self}.profile, {0})",
    selectPicture: "$method:sw.profilePage.selectPicture({self}, {self}.profile, {0})",

    // THE PAGE AS ITS OWN MODEL - its header and two columns are markdown, holding widgets and free markdown,
    // read from the materials the document carries (see swPage, the generator at the head of the document),
    // and written back into them as they are edited - so that the document, rebuilt from its materials, is
    // the page as now edited. The split between the columns is a CSS rule, itself a material
    // The materials as the document holds them - read from it once the page is made, since a layer's
    // definition binds to nothing outside it (AGENTS.md, "Layer definitions"). Defined here as literal
    // material, so that it is mat-forming, and a write within it, e.g. of one column, is applied to the page
    materials: {header: "", left: "", right: "", styles: "", loaded: false},
    loadMaterials: {$bindable: {bind: "sw.profilePage.loadMaterials({self})", onceOnly: true}},
    // Each material written back into its element in the document, as it changes
    writeMaterials: "$effect:window.swPage.writeMaterials({self}.materials)",
    headerHtml: "$compute:sw.profilePage.renderLayout({self}.materials.header)",
    leftHtml: "$compute:sw.profilePage.renderLayout({self}.materials.left)",
    rightHtml: "$compute:sw.profilePage.renderLayout({self}.materials.right)",
    header: {
        $component: {
            $layers: "sw.profilePage.layoutBlocks",
            material: "header",
            html: "{profilePage}.headerHtml"
        }
    },
    left: {
        $component: {
            $layers: "sw.profilePage.layoutBlocks",
            material: "left",
            html: "{profilePage}.leftHtml"
        }
    },
    right: {
        $component: {
            $layers: "sw.profilePage.layoutBlocks",
            material: "right",
            html: "{profilePage}.rightHtml"
        }
    },
    // The bar between the columns, whilst the page is edited - once released, the split it sets is written
    // into the CSS rule holding it, which alone applies it otherwise
    splitBar: {
        $component: {
            $layers: "fluid.resizeBar",
            before: "{profilePage}.left.view.container",
            after: "{profilePage}.right.view.container",
            minBefore: 160,
            minAfter: 240
        }
    },
    splitReleased: "$method:sw.profilePage.splitReleased({self}, {0})",
    // The panel editing the page as source, beside its body - disclosed from "Edit source" whilst the page is
    // edited, and docked there (sw.profilePage.dock), a bar setting it off. It renders into a container of its own,
    // made beside the body as the page is made - see sw.profilePage.makePanel
    panelOpen: false,
    togglePanel: "$method:sw.profilePage.togglePanel({self})",
    panelElements: {
        $bindable: {
            bind: "sw.profilePage.makePanel()",
            unbind: "sw.profilePage.removePanel({boundValue})",
            onceOnly: true
        }
    },
    dock: "$effect:sw.profilePage.dock({self}.panelOpen, {self}.editing)",
    editPanel: {
        $component: {
            $layers: "sw.profilePage.editPanel",
            panelContainer: "{profilePage}.panelElements.panel"
        }
    },
    panelBar: {
        $component: {
            $layers: "fluid.resizeBar",
            before: "{profilePage}.panelElements.body",
            after: "{profilePage}.panelElements.panel",
            minBefore: 320,
            minAfter: 280,
            view: {
                $component: {
                    targetContainer: "{profilePage}.panelElements.bar",
                    elideParent: true
                }
            }
        }
    },
    // The font and colours of elements which are not rich text, given from a bar shown over them whilst the page
    // is edited, written as rules of the page's styles - see sw-profilePage-styleBar.vue
    styleBar: {
        $component: {
            $layers: "sw.profilePage.styleBar"
        }
    },
    setStyles: "$method:sw.profilePage.setStyles({self}, {0})",
    // The markdown of one of the layout's materials, or the text of the page's styles or one of its SFCs, as
    // source in the panel - the material of the block last in hand, or as chosen. A widget may be moved here as
    // any markup is, and an image dropped
    // Shown first is "page", the page's whole text, as it would be published - see sw.profilePage.applyPageText
    sourceMaterial: "page",
    // The page's whole text as last typed, whilst it differs from the page rebuilt elsewhere than in its materials
    // and SFCs, which are applied in place - such a change takes effect only once the page is published or reloaded,
    // and is shown as typed rather than as the page rebuilds itself. Null whilst there is none
    pageDraft: null,
    pageDraftHidden: "$compute:sw.profilePage.isNull({self}.pageDraft)",
    // Shown afresh as the panel is opened, and as anything the page is rebuilt from changes - see refreshPageSource
    pageRevision: 0,
    showLayoutSource: {
        $effect: {
            func: "sw.profilePage.showLayoutSource",
            args: ["{self}.editPanel.layoutSource.controller", "{self}.materials", "{self}.sourceMaterial", "{self}.pageDraft",
                "{self}.panelOpen", "{self}.pageRevision", "{self}.sfcTexts"]
        }
    },
    // The material is that the view showed as the edit was made, as it tags it - not read from sourceMaterial, which
    // an invocation deferred whilst the page turns over would read only once it has, and perhaps changed
    layoutSourceChanged: "$method:sw.profilePage.sourceChanged({self}, {0}.detail.tag, {0}.detail.text)",
    // The text of an SFC as edited in the source view, by layer, not yet applied - applied once the editing
    // has rested, redefining the layer in place, and written into the document's <fluid-sfc>
    sfcEdits: {},
    applySFCEdits: {
        $effect: {
            func: "sw.profilePage.applySFCEdits",
            args: ["{self}.sfcEdits"],
            debounce: 600
        }
    },
    layoutSourceDrop: "$method:sw.profilePage.dropIntoSource({self}.connection, {self}.session, {self}.editPanel.layoutSource.controller, {0})",
    chooseSource: "$method:sw.profilePage.chooseSource({self}, {0})",
    // The SFCs opened in the source besides the page's own, e.g. by a double click on a widget, by layer - and the text
    // of each which the page imports rather than holds, fetched as it is opened
    openSFCs: [],
    sfcTexts: {},
    openWidgetSFC: "$method:sw.profilePage.openWidgetSFC({self}, {0})",
    sourceTabs: "$compute:sw.profilePage.sourceTabs({self}.sourceMaterial, {self}.openSFCs)",
    // The widgets which may be dragged from the palette into a column, each as a canned PTF document
    palette: "$compute:sw.profilePage.palette()",
    paletteEntries: {
        $component: {
            $layers: "sw.profilePage.paletteEntry",
            $for: {source: "{profilePage}.palette", valueAs: "entry"}
        }
    },
    // The page as now edited, rebuilt from its materials, handed to the Edit lens previewing it, whose own Publish
    // dialog is opened, to publish the site edited
    publish: "$method:sw.profilePage.publish({self}.materials)",
    // Whether the lens previewing the page holds edits of it not yet published - told the page by the lens
    unpublished: {
        $compute: {
            func: "sw.profilePage.showUnpublished",
            args: ["{self}.isOwner", "{self}.editing"]
        }
    },
    // The site this page is published as, by the convention every copy of MyPage keeps
    siteName: "mypage",
    siteAddress: "$compute:sw.profilePage.siteAddress({self}.siteName, {self}.handle)",

    // What the page holds in Graffiti - each shown at once as written, and committed after a moment's
    // idleness, last write winning. Written out as sw.graffiti.referents would make them, since a layer's
    // definition binds to nothing outside it - so calls no helper (AGENTS.md, "Layer definitions")
    graffitiSpec: {
        // Committed on request - as its owner leaves a field of it - rather than after each pause in their typing, since
        // each commit is a post and the deletion of its predecessors, every one confirmed with the data guard
        profile: {query: "profileQuery", write: "replace", commit: "request"},
        trust: {query: "trustQuery", write: "toggle", value: "trustValue"},
        guestbook: {query: "guestbookQuery", write: "collection"}
    },
    // The value written to each referent, until its write has been committed
    graffitiOverlay: {$reactiveRoot: {}},
    // The value of each referent as Graffiti holds it
    graffitiRemote: {
        profile: {
            $compute: {
                func: "sw.graffiti.query",
                args: ["{self}.connection", "{self}.profileQuery", "{self}.session"]
            }
        },
        trust: {
            $compute: {
                func: "sw.graffiti.query",
                args: ["{self}.connection", "{self}.trustQuery", "{self}.session"]
            }
        },
        guestbook: {
            $compute: {
                func: "sw.graffiti.query",
                args: ["{self}.connection", "{self}.guestbookQuery", "{self}.session"]
            }
        }
    },
    // The value of each referent as shown - as written, until committed, and otherwise as Graffiti holds it
    graffiti: {
        profile: {
            $lens: {
                source: "{self}.graffitiOverlay",
                path: "profile",
                forward: {func: "sw.graffiti.forward.replace", args: ["{0}", "{self}.graffitiRemote.profile"]},
                backward: {func: "sw.graffiti.backward.replace", args: ["{0}"]}
            }
        },
        trust: {
            $lens: {
                source: "{self}.graffitiOverlay",
                path: "trust",
                forward: {func: "sw.graffiti.forward.toggle", args: ["{0}", "{self}.graffitiRemote.trust"]},
                backward: {func: "sw.graffiti.backward.toggle", args: ["{0}"]}
            }
        },
        guestbook: {
            $lens: {
                source: "{self}.graffitiOverlay",
                path: "guestbook",
                forward: {func: "sw.graffiti.forward.collection", args: ["{0}", "{self}.graffitiRemote.guestbook"]},
                backward: {func: "sw.graffiti.backward.collection", args: ["{0}"]}
            }
        }
    },
    graffitiCommit: {
        $effect: {
            func: "sw.graffiti.scheduleCommits",
            args: ["{self}", "{self}.graffitiSpec", "{self}.graffitiOverlay", "{self}.graffitiRemote.profile",
                "{self}.graffitiRemote.trust", "{self}.graffitiRemote.guestbook"]
        }
    },
    graffitiError: "$compute:sw.graffiti.firstError({self}.graffitiOverlay)"
});

// Required fields identify an object; optional fields keep older versions readable - as the original's
sw.profilePage.objectSchema = (fields, actor, optionalFields) => ({
    properties: {
        ...(actor ? {actor: {const: actor}} : {}),
        value: {type: "object", required: Object.keys(fields), properties: {...fields, ...optionalFields}}
    }
});

sw.profilePage.profileSchema = account => sw.profilePage.objectSchema({
    name: {type: "string"},
    "profile picture": {type: "string"},
    bio: {type: "string"},
    describes: account ? {const: account} : {type: "string"},
    time: {type: "number"}
}, account);

sw.profilePage.connectionsSchema = owner => sw.profilePage.objectSchema({
    "top connections": {type: "array", items: {type: "string"}},
    time: {type: "number"}
}, owner);

sw.profilePage.mixtapeSchema = owner => sw.profilePage.objectSchema({
    title: {type: "string", minLength: 1},
    audio: {type: "string"},
    "mixtape account": {const: owner},
    time: {type: "number"}
}, owner, {
    "mixed on": {type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}
});

sw.profilePage.guestbookSchema = owner => sw.profilePage.objectSchema({
    content: {type: "string"},
    time: {type: "number"},
    "guestbook account": {const: owner}
});

sw.profilePage.trustSchema = owner => sw.profilePage.objectSchema({
    activity: {const: "Trust"},
    account: {const: owner},
    time: {type: "number"}
});

sw.profilePage.actorOf = session => session ? session.actor : null;

/**
 * Read the page's owner from its material, a JSON string
 * @return {String|null} The owner's DID, or null should the page name none, or none readable
 */
sw.profilePage.readOwner = function () {
    let togo = null;
    try {
        const owner = JSON.parse(document.getElementById("sw-owner")?.textContent || "null");
        togo = typeof(owner) === "string" && owner.trim() !== "" ? owner.trim() : null;
    } catch (error) {
        fluid.log("The page's owner, in <script id=\"sw-owner\">, is not a JSON string: ", error);
    }
    return togo;
};

// The account named by the page's address, window.address - a handle, e.g. alice.graffiti.actor, or alice for
// alice.graffiti.actor, or a DID - as resolved: {address, actor}, actor null whilst it is resolved or if it cannot be
sw.profilePage.addressOwner = fluid.cell({address: null, actor: null}, {name: "Owner named by the page's address"});

sw.profilePage.resolveAddressOwner = () => {
    const address = typeof(window.address) === "string" ? window.address.trim() : "";
    if (address && address !== sw.profilePage.addressOwner.get().address) {
        sw.profilePage.addressOwner.set({address, actor: null});
        const resolved = address.startsWith("did:") ? Promise.resolve(address) :
            new window.Graffiti().handleToActor(address.includes(".") ? address : address + ".graffiti.actor");
        resolved.then(actor => {
            if (sw.profilePage.addressOwner.get().address === address) {
                sw.profilePage.addressOwner.set({address, actor});
            }
        }, error => fluid.log("Could not resolve the page's address " + address + " to an account: ", error));
    } else if (!address && sw.profilePage.addressOwner.get().address) {
        sw.profilePage.addressOwner.set({address: null, actor: null});
    }
};
sw.profilePage.resolveAddressOwner();
window.addEventListener("addresschange", sw.profilePage.resolveAddressOwner);

/**
 * Choose the page's owner - the account named by its address, if any, or else the one written in it, or else, for a
 * page naming no one, e.g. the shared site MyPage addressed for no one, the signed-in visitor, whose own page it is
 * @param {String|null} writtenOwner - The owner written in the page
 * @param {String|null} sessionActor - The signed-in visitor, if any
 * @return {String|null} The owner's DID, or null whilst the address is resolved, or should there be none
 */
sw.profilePage.chooseOwner = (writtenOwner, sessionActor) => {
    const named = sw.profilePage.addressOwner.get();
    return named.address ? named.actor : writtenOwner || sessionActor || null;
};

/**
 * The handle of an account, should there be one
 * @param {Object} connection - The connection to Graffiti
 * @param {String|null} actor - The account's DID, if any
 * @return {Promise<String>|String} Its handle, or "" for none
 */
sw.profilePage.handleOf = (connection, actor) => actor ? sw.graffiti.handle(connection, actor) : "";

/**
 * Whether to offer the signed-in visitor a link to their own page - whilst they view another's
 * @param {String|null} sessionActor - The signed-in visitor, if any
 * @param {String|null} owner - The page's owner
 * @param {String} myHandle - The visitor's handle, once known
 * @return {Boolean} `true` if it is to be offered
 */
sw.profilePage.showMyPage = (sessionActor, owner, myHandle) => !!(sessionActor && owner && sessionActor !== owner && myHandle);

sw.profilePage.channelsOf = actor => actor ? [actor] : [];

sw.profilePage.mixtapeChannels = owner => ["mixtapes:" + owner];

sw.profilePage.isNonEmpty = list => list.length > 0;

sw.profilePage.atHandle = handle => "@" + handle;

sw.profilePage.displayName = profile => profile?.name?.trim() || "Unnamed";

sw.profilePage.pictureAlt = displayName => displayName + "’s profile picture";

// The profile's picture - a media URL, or a picture just dropped, held as a Blob until it is committed
sw.profilePage.pictureRef = profile => profile?.["profile picture"] || null;

// A promise of the profile's picture as a data URL, or null if it has none
sw.profilePage.picture = (connection, picture) => picture instanceof Blob ? sw.graffiti.dataUrl(picture) :
    picture ? sw.graffiti.media(connection, picture, {types: ["image/*"]}) : null;

// The bio's markdown, read as the original reads it - markdown-it, with HTML in the source escaped, and each
// newline within a paragraph a line break - and with an image held as Graffiti media rendered as an island
// which fetches it, since a browser cannot load a Graffiti media URL. Held as a global, by which the block
// editor finds it - see sw.markdownPipeline
window.swBioMarkdown = sw.markdownPipeline({
    markdown: {html: false, linkify: true, breaks: true},
    islandImages: [{test: url => url.startsWith("graffiti:"), layers: "sw.profilePage.mediaImage"}]
});

sw.profilePage.renderBio = profile => window.swBioMarkdown.render(profile?.bio?.trim() || "");

sw.profilePage.imageMedia = (graffiti, url) => sw.graffiti.media(graffiti, url, {types: ["image/*"]});

sw.profilePage.connectionsOf = result => result.selected?.value["top connections"] || [];

// The newest profile of each actor which describes that actor, keyed by actor
sw.profilePage.newestSelfDescribed = result => {
    const togo = {};
    result.objects.filter(item => item.actor === item.value.describes).forEach(item => {
        if (!togo[item.actor] || item.value.time > togo[item.actor].value.time) {
            togo[item.actor] = item;
        }
    });
    return togo;
};

sw.profilePage.lookup = (map, key) => map[key] || null;

sw.profilePage.friendName = (profile, handle) => profile?.value.name?.trim() || "@" + handle;

sw.profilePage.friendPictureAlt = displayName => displayName + "’s picture";

sw.profilePage.visitLabel = displayName => "Visit " + displayName + " on MyPage";

// Links into social.wiki, composed as the original composes them, by the kernel's window.route
sw.profilePage.messageHref = owner => {
    const route = window.route;
    const chatPage = route.composeAddress("ourchats", route.composeQuery(new URLSearchParams({to: owner})));
    return "#/" + route.composeAddress("v", route.composeQuery(undefined, chatPage));
};

sw.profilePage.friendPageHref = handle => {
    const route = window.route;
    const page = route.composeAddress("mypage", route.composeQuery(undefined, route.composeAddress(handle, "")));
    return "#/" + route.composeAddress("v", route.composeQuery(undefined, page));
};

sw.profilePage.mixedOn = mixtape => mixtape.value["mixed on"] || null;

sw.profilePage.mixedOnLabel = mixedOn => new Date(mixedOn + "T00:00:00").toLocaleDateString(undefined,
    {year: "numeric", month: "long", day: "numeric"});

sw.profilePage.audio = (graffiti, mixtape) => sw.graffiti.media(graffiti, mixtape.value.audio, {types: ["audio/*"]});

sw.profilePage.playLabel = title => "Play " + title;

sw.profilePage.date = time => new Date(time).toLocaleDateString();

sw.profilePage.isAuthor = (actor, entry) => !!actor && actor === entry.actor;

sw.profilePage.trustLabel = trusted => trusted ? "✓ Trusted" : "🤝 Trust";

sw.profilePage.login = self => fluid.unwrapProxy(fluid.peekMember(self, "connection")).login();

// Signing adds a note to the guestbook, shown at once
sw.profilePage.signGuestbook = self => {
    const text = self.message.trim();
    if (text) {
        sw.graffiti.addTo(self, "guestbook", {content: text, "guestbook account": self.owner});
        self.message = "";
        fluid.cell.stabilize();
    }
};

sw.profilePage.removeEntry = (entryComponent, page) => {
    sw.graffiti.removeFrom(page, "guestbook", fluid.peekMember(entryComponent, "entry"));
};

sw.profilePage.toggleTrust = (self, session, trusted) => {
    if (session === null) {
        sw.profilePage.login(self);
    } else {
        self.graffiti.trust = !trusted;
        fluid.cell.stabilize();
    }
};

sw.profilePage.trustDisabled = (session, result) => fluid.isUnavailable(session) || session === undefined ||
    !!session && fluid.isUnavailable(result);

sw.profilePage.isOwner = (actor, owner) => !!actor && actor === owner;

sw.profilePage.not = value => !value;

/**
 * Add layers to the page, each as an SFC of its own, so that the page published holds them - a layer written in
 * JavaScript is wrapped as the script of an SFC
 * @param {Object[]} files - The layers, as by fluid.blockEditor.layerFiles - `{layer, kind, text}` each
 */
sw.profilePage.addLayerFiles = function (files) {
    files.forEach(file => window.swPage.addSFC(file.layer, file.kind === "sfc" ? file.text :
        "<script>\n\"use strict\";\n" + file.text.replace(/<\/script/gi, "<\\/script") + "\n</" + "script>"));
};

/**
 * Add to the page the layers of a widget dropped or pasted into it, as SFCs of its own. One the page holds inline is
 * rewritten should the widget bring it otherwise; one it imports, e.g. one of its own widgets, is left to its import
 * unless the widget brings it otherwise; any other, new to the page, is added
 * @param {Object} page - The profile page
 * @param {Object[]} files - The layers, as by fluid.blockEditor.layerFiles - `{layer, kind, text, pageDiffers}` each
 * @return {String[]} The names of the layers added or rewritten
 */
sw.profilePage.addDroppedLayers = (page, files) => {
    const added = files.filter(file => {
        const inline = !!window.swPage.sfcElement(file.layer);
        // A layer the page imports is acquired from a URL - registering a layer, as the dropped widget's are, also
        // enters it in the import map, but with none
        const imported = !!fluid.importMap[file.layer]?.url;
        return inline ? file.pageDiffers : !imported || file.pageDiffers;
    });
    sw.profilePage.addLayerFiles(added);
    if (added.length > 0) {
        sw.profilePage.refreshPageSource(page);
    }
    return added.map(file => file.layer);
};

sw.profilePage.bindDroppedLayers = page => {
    const listener = event => {
        let detail = null;
        try {
            detail = typeof(event.detail) === "string" ? JSON.parse(event.detail) : event.detail;
        } catch (error) {
            fluid.log("Ignoring an unreadable announcement of a widget's layers: ", error);
        }
        if (detail && Array.isArray(detail.files)) {
            sw.profilePage.addDroppedLayers(page, detail.files);
        }
    };
    document.addEventListener("fluid-block-edit-files", listener);
    return listener;
};

sw.profilePage.unbindDroppedLayers = listener => {
    document.removeEventListener("fluid-block-edit-files", listener);
};

/**
 * Send the page's text, as it now rebuilds, to the lens previewing it, should it differ from what was last sent
 * @param {Object} materials - The page's materials, whose changes this follows
 */
sw.profilePage.sendLiveSource = materials => {
    if (fluid.unwrapProxy(materials)?.loaded && typeof(window.emit) === "function") {
        window.swPage.writeMaterials(fluid.unwrapProxy(materials));
        const text = window.swPage.rebuild();
        // The text as loaded is sent too, which the lens, holding it already, ignores - a page's first run here may
        // follow an edit, which is not to be taken for the text as loaded
        if (text !== window.swPage.lastSent) {
            window.swPage.lastSent = text;
            window.emit("sw-infusion-live-source", {html: text});
        }
    }
};

/**
 * Whether one of Infusion's histories may be stepped through - read from its cells, so that a computation of it is
 * reevaluated as the history changes
 * @param {String} stack - "live" or "definitions"
 * @param {String} direction - "back" or "forward"
 * @return {Boolean} `true` if it may
 */
sw.profilePage.canStep = (stack, direction) => fluid.history[stack][direction === "back" ? "canBack" : "canForward"].get();

/**
 * Step back or forward through one of Infusion's histories
 * @param {String} stack - "live" or "definitions"
 * @param {String} direction - "back" or "forward"
 * @return {Boolean} `true` if a record was stepped through
 */
sw.profilePage.stepHistory = (stack, direction) => direction === "back" ? fluid.history.stepBack(fluid.history[stack]) :
    fluid.history.stepForward(fluid.history[stack]);

// The history commands bound to keys - by the key, with Shift or without, and the modifier of the platform
sw.profilePage.historyCommands = [
    {key: "z", shift: false, stack: "live", direction: "back"},
    {key: "y", shift: false, stack: "live", direction: "forward"},
    {key: "z", shift: true, stack: "definitions", direction: "back"},
    {key: "y", shift: true, stack: "definitions", direction: "forward"}
];

/**
 * Bind the keys of the history commands whilst the page is edited - a key typed whilst editing text, e.g. in a field,
 * in a block edited in place or in the source view, is left to what is edited, which has its own undo
 * @param {Object} page - The profile page
 * @return {Function} The listener bound
 */
sw.profilePage.bindHistoryKeys = page => {
    // Each write is a step of its own - writes are not coalesced into bursts, since a deletion and a paste made in quick
    // succession are distinct acts, and typing in place is undone by what is typed into whilst it holds the focus
    const isApple = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || "");
    const listener = event => {
        const modified = isApple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        const key = typeof(event.key) === "string" ? event.key.toLowerCase() : null;
        const command = key && modified && !event.altKey ?
            sw.profilePage.historyCommands.find(one => one.key === key && one.shift === event.shiftKey) : null;
        if (command && fluid.peekMember(page, "editing") === true && !fluid.blockEditor.isTypingInto(document.activeElement)) {
            event.preventDefault();
            event.stopPropagation();
            sw.profilePage.stepHistory(command.stack, command.direction);
        }
    };
    window.addEventListener("keydown", listener, true);
    return listener;
};

sw.profilePage.unbindHistoryKeys = listener => {
    window.removeEventListener("keydown", listener, true);
};

sw.profilePage.commitProfile = page => {
    sw.graffiti.requestCommit(page, fluid.peekMember(page, "graffitiSpec"), "profile");
};

sw.profilePage.finishEdit = page => {
    page.editing = false;
    fluid.cell.stabilize();
    sw.profilePage.commitProfile(page);
};

sw.profilePage.bindCommitOnHide = page => {
    const listener = () => {
        if (document.visibilityState === "hidden") {
            sw.profilePage.commitProfile(page);
        }
    };
    document.addEventListener("visibilitychange", listener);
    window.addEventListener("pagehide", listener);
    return listener;
};

sw.profilePage.unbindCommitOnHide = listener => {
    document.removeEventListener("visibilitychange", listener);
    window.removeEventListener("pagehide", listener);
};

sw.profilePage.canAdopt = (actor, owner) => typeof(actor) === "string" && actor !== owner;

/**
 * The page's text, as rebuilt, made someone else's - its owner, the material <script id="sw-owner">, their DID
 * @param {String} text - The page's text
 * @param {String} owner - The new owner's DID
 * @return {String} The text, owned by them
 */
sw.profilePage.withOwner = (text, owner) => text.replace(/(<script\b[^>]*\bid="sw-owner"[^>]*>)[\s\S]*?(<\/script>)/,
    (match, before, after) => before + JSON.stringify(owner) + after);

/**
 * Adopt the page - hand a copy of it, as it now stands, with the visitor signed in as its owner, to social.wiki's Edit
 * lens as the draft of a new site, which the lens asks them to name as they publish it. Their copy shows their own
 * profile, friends, guestbook and mixtapes, and they alone may edit it live. The text is also held as
 * window.swPage.adopted
 * @param {String} actor - The DID of the visitor signed in
 */
sw.profilePage.adopt = actor => {
    const text = sw.profilePage.withOwner(window.swPage.rebuild(), actor);
    window.swPage.adopted = text;
    const route = window.route;
    const params = new URLSearchParams({draft: text, path: "code"});
    window.navigate("#/" + route.composeAddress("e", route.composeQuery(params)));
};

/**
 * Whether the page is to be edited live - by its owner, signed in, once their profile is known, whilst social.wiki's
 * Edit lens previews it, which holds its text as its draft. In the View lens, or anywhere no Edit lens answers the page,
 * it is never edited, since nothing would keep its edits
 * @param {Boolean} isOwner - Whether the signed-in user owns the page
 * @param {Object|undefined} result - The profile as Graffiti holds it
 * @return {Boolean} `true` if it is to be edited live
 */
sw.profilePage.mayEdit = (isOwner, result) => isOwner === true && !fluid.isUnavailable(result) && sw.profilePage.lensLive.get();

/**
 * Begin editing the page live as soon as it may be, and end it should whoever is signed in prove not to be its owner,
 * e.g. on signing out - its profile momentarily unavailable as it is written does not end it
 * @param {sw.profilePage} self - The page
 * @param {Boolean} mayEdit - Whether it may be edited live - see sw.profilePage.mayEdit
 * @param {Boolean} isOwner - Whether the signed-in user owns the page
 * @param {Boolean} editing - Whether it is edited live
 */
sw.profilePage.editInLens = (self, mayEdit, isOwner, editing) => {
    if (mayEdit && editing === false) {
        self.startEdit();
    } else if (isOwner === false && editing === true) {
        self.finishEdit();
    }
};

sw.profilePage.bioText = bio => bio || "";

sw.profilePage.showSource = (controller, profile) => controller.setText(profile?.bio || "");

sw.profilePage.setBio = (self, profile, text) => {
    if (text !== (profile?.bio || "")) {
        sw.profilePage.writeProfile(self, profile, {bio: text});
    }
};

/**
 * Host a block editor, as the extension hosts it on a wend site - hearing the source it announces as each edit,
 * and the files dropped into it - for its own container alone, since its events bubble through any block
 * editor it is nested within, e.g. the bio's through its column's
 * @param {Element} container - The block editor's container
 * @param {Function} setText - Takes the source as edited
 * @param {Function} drop - Takes what was dropped, `{slot, files}`
 * @param {Function} [focus] - Takes the lines of the block in hand, `{startLine, endLine}`
 * @return {Object} The container, and its listeners by type
 */
sw.profilePage.hostBlockEdits = (container, setText, drop, focus) => {
    const own = listener => event => {
        if (event.target === container) {
            listener(JSON.parse(event.detail));
        }
    };
    const listeners = {
        "fluid-block-edit-source": own(detail => setText(detail.text)),
        "fluid-block-edit-drop": own(detail => drop(detail)),
        "fluid-block-edit-focus": own(detail => focus && focus(detail))
    };
    Object.entries(listeners).forEach(([type, listener]) => container.addEventListener(type, listener));
    return {container, listeners};
};

sw.profilePage.unhostBlockEdits = ({container, listeners}) => {
    Object.entries(listeners).forEach(([type, listener]) => container.removeEventListener(type, listener));
};

/**
 * Post each image among some files as Graffiti media, returning the markdown of each, for the bio
 * @param {Object} connection - The Graffiti connection
 * @param {Object} session - The session of the owner
 * @param {Blob[]} files - The files, each with a `name` - any which is not an image is passed over
 * @return {Promise<String>} The markdown of the images, separated by spaces
 */
sw.profilePage.postImages = async (connection, session, files) => {
    const images = files.filter(file => file.type.startsWith("image/"));
    const urls = await Promise.all(images.map(file => sw.graffiti.postMedia(connection, file, session)));
    return images.map((file, i) => `![${file.name.replace(/\.[^.]*$/, "").replace(/[[\]]/g, "")}](${urls[i]})`).join(" ");
};

// Files dropped into blocks edited in place, as the block editor announces them - images are posted as media,
// and the place they were dropped filled with them
sw.profilePage.dropIntoBlocks = async (connection, session, {slot, files}) => {
    const blobs = files.map(file => {
        const bytes = Uint8Array.from(atob(file.content), c => c.charCodeAt(0));
        return new File([bytes], file.name, {type: file.type});
    });
    let markdown = "";
    try {
        markdown = await sw.profilePage.postImages(connection, session, blobs);
    } finally {
        fluid.blockEditor.fillSlotById(slot, markdown);
    }
};

// Files dropped into a source view - images are posted as media, and inserted at the cursor
sw.profilePage.dropIntoSource = async (connection, session, controller, event) => {
    event.preventDefault();
    const markdown = await sw.profilePage.postImages(connection, session, event.detail.files);
    if (markdown) {
        controller.insertBlock(markdown);
    }
};

// The fields of a profile the page writes, as the Vue page writes them. A profile read back from Graffiti may hold
// others, e.g. those the data guard stamps on what it confirms, which a page may not write - "App cannot set reserved
// guard fields" - so that only these are carried into a new one
sw.profilePage.profileFields = ["name", "bio", "profile picture", "describes"];

// Write the profile, shown at once - one written for the first time is written whole, as its schema requires
sw.profilePage.writeProfile = (self, current, changes) => {
    const kept = Object.fromEntries(sw.profilePage.profileFields.filter(field => current && current[field] !== undefined)
        .map(field => [field, current[field]]));
    self.graffiti.profile = {name: "", bio: "", "profile picture": "", describes: self.owner, ...kept, ...changes};
    fluid.cell.stabilize();
};

sw.profilePage.startEdit = (self, profile) => {
    self.editing = true;
    if (!profile) {
        sw.profilePage.writeProfile(self, profile, {});
    }
    fluid.cell.stabilize();
};

sw.profilePage.dragEnter = self => {
    if (self.editing && !self.dragOver) {
        self.dragOver = true;
        fluid.cell.stabilize();
    }
};

sw.profilePage.dragLeave = self => {
    if (self.dragOver) {
        self.dragOver = false;
        fluid.cell.stabilize();
    }
};

// A file dropped onto the picture whilst editing - one which is not an image is refused
sw.profilePage.dropPicture = (self, profile, event) => {
    self.dragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (self.editing && file) {
        sw.profilePage.choose(self, profile, file);
    }
    fluid.cell.stabilize();
};

sw.profilePage.selectPicture = (self, profile, event) => {
    const file = event.target.files?.[0];
    if (file) {
        sw.profilePage.choose(self, profile, file);
    }
    // So that choosing the same file again is noticed
    event.target.value = "";
};

// The picture is written as the file itself, shown at once, and posted as media when committed
sw.profilePage.choose = (self, profile, file) => {
    if (file.type.startsWith("image/")) {
        sw.profilePage.writeProfile(self, profile, {"profile picture": file});
        // A picture chosen is a complete edit
        sw.profilePage.commitProfile(self);
    }
};

// THE LAYOUT - the header and each column is markdown, edited in place by Infusion's block editor whilst the
// page is edited, holding widgets as islands, and free markdown between them
window.swPageMarkdown = sw.markdownPipeline({
    markdown: {html: true, linkify: true, breaks: true},
    islandImages: [{test: url => url.startsWith("graffiti:"), layers: "sw.profilePage.mediaImage"}]
});

sw.profilePage.renderLayout = markdown => window.swPageMarkdown.render(markdown || "");

sw.profilePage.loadMaterials = page => {
    page.materials = {...window.swPage.readMaterials(), loaded: true};
    fluid.cell.stabilize();
    return true;
};

sw.profilePage.setMaterial = (page, material, text) => {
    if (page.materials[material] !== text) {
        page.materials[material] = text;
        fluid.cell.stabilize();
    }
};

sw.profilePage.isNull = value => value === null;

// Show the page's whole text afresh, should it be shown, once something it is rebuilt from has changed other than its
// markdown materials - e.g. the split, or an SFC
sw.profilePage.refreshPageSource = page => {
    page.pageRevision = fluid.peekMember(page, "pageRevision") + 1;
    fluid.cell.stabilize();
};

sw.profilePage.showLayoutSource = (controller, materials, material, pageDraft, panelOpen, pageRevision, sfcTexts) => {
    // The controller is the source view's own object, whose tag is set on it - not material of the page
    const view = fluid.unwrapProxy(controller);
    const changed = view.tag !== material;
    view.tag = material;
    if (changed) {
        view.setLanguage(sw.profilePage.sourcePathOf(material));
    }
    if (material === "page") {
        // The materials are written into the document first, so that the page rebuilt holds them as they now stand
        window.swPage.writeMaterials(fluid.unwrapProxy(materials));
        view.setText(pageDraft === null || pageDraft === undefined ? window.swPage.rebuild() : pageDraft);
    } else {
        const layerName = material.substring(sw.profilePage.sfcPrefix.length);
        view.setText(!material.startsWith(sw.profilePage.sfcPrefix) ? materials?.[material] || "" :
            window.swPage.sfcElement(layerName) ? window.swPage.readSFC(layerName) : sfcTexts?.[layerName] || "");
    }
};

/**
 * The path by which the text of a material, or an SFC, or the whole page, is named - by which the source view chooses
 * its language, and the AI is told what it is sent
 * @param {String} material - The material, e.g. "page", "left", "styles" or "sfc:sw.widget.card"
 * @return {String} Its path, e.g. "page.html", "left.md", "styles.css" or "sfc/sw-widget-card.vue"
 */
sw.profilePage.sourcePathOf = material => material.startsWith(sw.profilePage.sfcPrefix) ?
    "sfc/" + material.substring(sw.profilePage.sfcPrefix.length).replace(/\./g, "-") + ".vue" :
    material === "page" ? "page.html" : material === "styles" ? "styles.css" : material + ".md";

/**
 * Apply the page's whole text as edited in the source view - what it holds of each of the page's materials, and each
 * of its SFCs, applied in place as an edit of that material or SFC is. Should it differ from the page rebuilt elsewhere,
 * e.g. in its head, it is held as a draft, taking effect only once the page is published or reloaded
 * @param {Object} page - The profile page
 * @param {String} text - The page's whole text
 */
sw.profilePage.applyPageText = (page, text) => {
    const parsed = new DOMParser().parseFromString(text, "text/html");
    const swPage = window.swPage;
    const textOf = id => parsed.getElementById("sw-" + id)?.textContent;
    const unwrap = value => value.replace(/^\n/, "").replace(/\n[ \t]*$/, "");
    swPage.markdownMaterials.forEach(name => {
        const material = textOf(name);
        if (material !== undefined) {
            sw.profilePage.setMaterial(page, name, unwrap(material).replace(/<\\\/script/gi, "<" + "/script"));
        }
    });
    const styles = textOf("styles");
    sw.profilePage.setMaterial(page, "styles", styles === undefined ? "" : unwrap(styles));
    // Every other <style> of the page is applied as it stands, e.g. the split's, or a rule added beside it
    parsed.querySelectorAll("style[id]").forEach(element => {
        const live = element.id === "sw-styles" ? null : document.getElementById(element.id);
        if (live && live.tagName === "STYLE" && live.textContent !== element.textContent) {
            live.textContent = element.textContent;
        }
    });
    parsed.querySelectorAll("fluid-sfc").forEach(element => {
        const layerName = element.getAttribute("layer");
        const template = [...element.children].find(child => child.tagName === "TEMPLATE");
        if (layerName && template && swPage.sfcElement(layerName) && template.innerHTML !== swPage.readSFC(layerName)) {
            page.sfcEdits[layerName] = template.innerHTML;
        }
    });
    swPage.writeMaterials(fluid.unwrapProxy(fluid.peekMember(page, "materials")));
    page.pageDraft = swPage.rebuild() === text ? null : text;
    fluid.cell.stabilize();
};

sw.profilePage.materialLabels = {page: "Page", header: "Header", left: "Left column", right: "Right column", styles: "Styles"};

// A material named "sfc:<layer>" is the text of one of the page's SFCs
sw.profilePage.sfcPrefix = "sfc:";

sw.profilePage.sourceChanged = (page, material, text) => {
    if (!material) {
        // An edit made before the view showed anything
    } else if (material === "page") {
        sw.profilePage.applyPageText(page, text);
    } else if (material.startsWith(sw.profilePage.sfcPrefix)) {
        page.sfcEdits[material.substring(sw.profilePage.sfcPrefix.length)] = text;
        fluid.cell.stabilize();
    } else {
        sw.profilePage.setMaterial(page, material, text);
    }
};

// Each SFC edited, redefined in place - its layer, and every component of it, turned over with the page's
// state kept - and written into the document, so that the page rebuilt holds it
// An SFC the page imports, rather than holds, becomes its own as it is first edited - held inline, as a <fluid-sfc>, in
// place of its import, so that the page published holds the edit - see window.swPage.addSFC
sw.profilePage.applySFCEdits = edits => {
    Object.entries(fluid.unwrapProxy(edits) || {}).forEach(([layerName, text]) => {
        if (!window.swPage.sfcElement(layerName)) {
            window.swPage.addSFC(layerName, text);
            fluid.loadSFCText(layerName, text);
        } else if (text !== window.swPage.readSFC(layerName)) {
            window.swPage.writeSFC(layerName, text);
            fluid.loadSFCText(layerName, text);
        }
    });
};

// The source shows the page's whole text, and an SFC in a tab of its own - each the page holds, and each opened
sw.profilePage.sourceTabs = (chosen, openSFCs) => ["page", ...Array.from(new Set([...window.swPage.sfcLayers(), ...fluid.unwrapProxy(openSFCs) || []]))
    .map(layer => sw.profilePage.sfcPrefix + layer)].map(material =>
    ({material, label: material === "page" ? "Page" : material.substring(sw.profilePage.sfcPrefix.length) + " (SFC)",
        chosen: material === chosen}));

/**
 * Open the SFC of a widget double clicked on whilst the page is edited, in a tab of the source - fetching its text from
 * where the page imports it from, should it not hold it - see sw.profilePage.openSFC
 * @param {Object} page - The profile page
 * @param {MouseEvent} event - The double click
 */
sw.profilePage.openWidgetSFC = (page, event) => {
    const target = event.target && event.target.nodeType === 1 ? event.target : event.target?.parentElement;
    // Not one which edits text within the widget, nor one on its controls
    const island = target && !target.closest("[data-fluid-block=\"editable\"], [contenteditable], input, textarea, select, button") ?
        target.closest("[fluid-layers][fluid-id]") : null;
    if (island && fluid.peekMember(page, "editing") === true) {
        sw.profilePage.openSFC(page, island.getAttribute("fluid-layers").split(/\s+/)[0]);
    }
};

/**
 * Open the SFC defining a layer in a tab of the source, disclosing it - its text as the page holds it, or else as it is
 * fetched from where the page imports it
 * @param {Object} page - The profile page
 * @param {String} layerName - The layer, e.g. "sw.widget.friends"
 * @return {Promise} Resolves once it is shown
 */
sw.profilePage.openSFC = async (page, layerName) => {
    const imported = fluid.importMap[layerName];
    if (!window.swPage.sfcElement(layerName) && !fluid.peekMember(page, "sfcTexts")[layerName] && imported) {
        const response = await fetch(imported.url);
        page.sfcTexts[layerName] = response.ok ? await response.text() : "";
    }
    if (!fluid.peekMember(page, "openSFCs").includes(layerName)) {
        page.openSFCs = [...fluid.peekMember(page, "openSFCs"), layerName];
    }
    page.sourceMaterial = sw.profilePage.sfcPrefix + layerName;
    page.panelOpen = true;
    fluid.cell.stabilize();
};

sw.profilePage.chooseSource = (page, event) => {
    page.sourceMaterial = event.currentTarget.dataset.material;
    fluid.cell.stabilize();
};

// A block taken in hand is shown in the source, within the page's whole text, should that be shown. The source view is
// peeked, not supplied as an argument, since it is absent whilst the panel is closed, and unavailable whilst the panel
// turns over - when there is nothing to show the block in
sw.profilePage.layoutFocused = (page, material, range) => {
    const shown = fluid.peekMember(page, "sourceMaterial");
    const controller = fluid.peekMember(page, "editPanel.layoutSource.controller");
    if (shown === "page" && controller && !fluid.isUnavailable(controller) && typeof(controller.getText) === "function") {
        const offset = sw.profilePage.materialLine(controller.getText(), material);
        if (offset >= 0 && range) {
            controller.showBlock({startLine: range.startLine + offset, endLine: range.endLine + offset});
        }
    }
    // Whilst an SFC is shown, it is left shown
};

/**
 * The line of the page's whole text at which a material's own text begins - the line after its element's opening tag
 * @param {String} text - The page's whole text
 * @param {String} material - The material, e.g. "left"
 * @return {Number} The line, counted from 0, or -1 should the text hold no such material
 */
sw.profilePage.materialLine = (text, material) => {
    const lines = text.split("\n");
    const at = lines.findIndex(line => line.includes("id=\"sw-" + material + "\""));
    return at < 0 ? -1 : at + 1;
};

sw.profilePage.setStyles = (page, text) => sw.profilePage.setMaterial(page, "styles", text);

sw.profilePage.togglePanel = page => {
    page.panelOpen = !fluid.peekMember(page, "panelOpen");
    fluid.cell.stabilize();
};

/**
 * Make the containers of the panel editing the page as source, and of the bar setting it off, beside the page's
 * <body>, outside it - so that the page's layout is disturbed as little as possible, and nothing of them is part of the
 * page rebuilt, which writes only its head and body (window.swPage.rebuild)
 * @return {Object} `{body, bar, panel}` - the body, and the containers
 */
sw.profilePage.makePanel = () => {
    const bar = document.createElement("div");
    bar.className = "sw-edit-resize-bar";
    const panel = document.createElement("div");
    panel.className = "sw-edit-panel";
    document.documentElement.append(bar, panel);
    return {body: document.body, bar, panel};
};

sw.profilePage.removePanel = elements => {
    if (elements) {
        elements.bar.remove();
        elements.panel.remove();
    }
};

/**
 * Dock the panel beside the page's body whilst it is open and the page edited, or withdraw it - as "Edit in Infusion"
 * docks its own (fluid.staticEditing.dock), by the `fl-docking-area-mode` of the root element. The body then scrolls
 * within its share, so the page's scroll is carried across
 * @param {Boolean} open - Whether the panel is open
 * @param {Boolean} editing - Whether the page is edited
 */
sw.profilePage.dock = (open, editing) => {
    const root = document.documentElement;
    const on = open === true && editing === true;
    const wasDocked = (root.getAttribute("fl-docking-area-mode") || "").includes("edge");
    if (on !== wasDocked) {
        const top = wasDocked ? document.body.scrollTop : window.scrollY;
        root.setAttribute("fl-docking-area-mode", on ? "right edge" : "minimized");
        if (on) {
            document.body.scrollTop = top;
        } else {
            window.scrollTo(0, top);
        }
    }
};

// The split between the columns, as the bar left it, written into the CSS rule holding it
sw.profilePage.splitReleased = (self, event) => {
    if (event.target.closest && event.target.closest(".fl-resize-bar")) {
        const basis = fluid.peekMember(self, "left.view.container").style.flexBasis;
        if (basis) {
            window.swPage.writeSplit(basis);
            sw.profilePage.refreshPageSource(self);
        }
    }
};

// The widgets which may be placed in the layout, each as a canned PTF document - its layer alone, which the
// page defines, so that a widget dropped renders at once
sw.profilePage.widgets = [
    {layer: "sw.widget.about", label: "About me"},
    {layer: "sw.widget.message", label: "Message me"},
    {layer: "sw.widget.trust", label: "Trust"},
    {layer: "sw.widget.friends", label: "Top friends"},
    {layer: "sw.widget.mixtapes", label: "Mixtapes"},
    {layer: "sw.widget.guestbook", label: "Guestbook"},
    {layer: "sw.widget.name", label: "Name"},
    // A card of the owner's own - a title, and free markdown, e.g. a status, or what is playing. Its content is live from
    // the first, as a card once edited is, so that the first edit typed into a fresh card does not make its content live
    // - which would remerge the card, rendering it afresh under the caret - see fluid.pathToLive
    {layer: "sw.widget.card", label: "Card", potentia: {content: {title: "A card", body: "Write here"}},
        live: {content: {title: "A card", body: "Write here"}}}
];

/**
 * A widget of the palette as a canned PTF document - its potentia, and the values written into its live layer, if any
 * @param {String} layer - The widget's layer
 * @param {Object} [potentia] - Its potentia
 * @param {Object} [live] - The values written into its live layer as it is made
 * @return {String} The PTF document
 */
sw.profilePage.widgetPTF = (layer, potentia, live) => fluid.ptf.encode([{kind: "potentia", contentType: fluid.layerMimeTypes.json,
    filename: fluid.ptf.segsToFilename([]), body: JSON.stringify({$layers: [layer], ...potentia}, null, 4)},
...(live ? [{kind: "live", contentType: fluid.layerMimeTypes.json, filename: fluid.ptf.segsToFilename([]), body: JSON.stringify(live, null, 4)}] : [])]);

sw.profilePage.palette = () => sw.profilePage.widgets.map(widget => ({...widget, ptf: sw.profilePage.widgetPTF(widget.layer, widget.potentia, widget.live)}));

sw.profilePage.dragWidget = (entry, event) => {
    event.dataTransfer.setData(fluid.blockEditor.ptfDragType, entry.ptf);
    event.dataTransfer.effectAllowed = "copy";
};

// The page's own address - a site does not know its own name or address (DOCUMENT_AUTHORING.md), but a copy of
// MyPage is the site of its owner named by convention, as each composes its friends' addresses - see
// sw.profilePage.friendPageHref
sw.profilePage.siteAddress = (siteName, handle) => {
    const route = window.route;
    return route.composeAddress(siteName, route.composeQuery(undefined, route.composeAddress(handle, "")));
};

// Whether the Edit lens previewing the page holds edits of it not yet published, as it tells the page by the event
// sw-infusion-live-state {unpublished} - in reply to sw-infusion-live-hello, sent as the page loads, and whenever it
// changes. A lens which does not offer live editing, or none, says nothing, and the page shows nothing
sw.profilePage.liveState = fluid.cell(false, {name: "Edit lens's unpublished state"});
sw.profilePage.lensIsLive = false;
sw.profilePage.lensLive = fluid.cell(false, {name: "Edit lens answering the page"});
window.addEventListener("sw-infusion-live-state", event => {
    sw.profilePage.lensIsLive = true;
    sw.profilePage.lensLive.set(true);
    sw.profilePage.liveState.set(!!event.detail?.unpublished);
});
/**
 * Announce the page to the Edit lens previewing it, should there be one, by sw-infusion-live-hello, as the page loads.
 * The lens answers by sw-infusion-live-state, whereupon its owner, signed in, edits it live - see sw.profilePage.mayEdit
 */
sw.profilePage.helloLens = () => {
    if (typeof(window.emit) === "function") {
        window.emit("sw-infusion-live-hello", {});
    }
};
sw.profilePage.helloLens();

/**
 * Report, for diagnosis, what governs the note that the page has unpublished edits - run `sw.profilePage.diagnose()`
 * in the console of the page's own frame
 * @return {Object} What the page knows of its lens and its owner
 */
sw.profilePage.diagnose = () => {
    const found = fluid.queryILSelector(fluid.globalInstantiator.rootComponent, "sw.profilePage");
    const page = Array.isArray(found) ? found[0] : found;
    const member = name => page ? fluid.unwrapProxy(fluid.peekMember(page, name)) : "no page";
    return {
        version: fluid.version,
        guard: window.guard?.id,
        emit: typeof(window.emit),
        lensIsLive: sw.profilePage.lensIsLive,
        lensSaysUnpublished: sw.profilePage.liveState.get(),
        mayEdit: member("mayEdit"),
        lastSentLength: window.swPage?.lastSent?.length,
        owner: member("owner"),
        sessionActor: member("sessionActor"),
        isOwner: member("isOwner"),
        editing: member("editing"),
        unpublished: member("unpublished"),
        barShown: !!document.querySelector(".unpublished-toolbar")
    };
};

/**
 * Whether to show that the page has edits not yet published - to its owner, or whilst it is edited
 * @param {Boolean} isOwner - Whether the signed-in user owns the page
 * @param {Boolean} editing - Whether the page is edited live
 * @return {Boolean} `true` if the lens holds unpublished edits and they are to be shown
 */
sw.profilePage.showUnpublished = (isOwner, editing) => sw.profilePage.liveState.get() && (isOwner === true || editing === true);

// Hand the page as now edited to the Edit lens previewing it, as its draft, at once rather than after the pause of
// sendLiveSource, and open the lens's own Publish dialog, for the site it edits. The text is also held as
// window.swPage.published
sw.profilePage.publish = materials => {
    window.swPage.writeMaterials(fluid.unwrapProxy(materials));
    const text = window.swPage.rebuild();
    window.swPage.published = text;
    window.swPage.lastSent = text;
    if (typeof(window.emit) === "function") {
        window.emit("sw-infusion-live-source", {html: text});
        window.emit("sw-infusion-live-publish", {});
    }
};

// THE WIDGETS - each placed in the layout as an island, rendering what the page holds
</script>

<template>
    <div class="shell" @class="sw-editing:@{editing}" @ondblclick="{self}.openWidgetSFC({0})">
        <div @if="signedOut" class="page-toolbar sign-in-toolbar">
            <span class="sign-in-note">You're not signed in on this page.</span>
            <button type="button" class="sign-in" @onclick="{self}.login()">Log in</button>
        </div>
        <div @if="unpublished" class="page-toolbar unpublished-toolbar">
            <span class="unpublished-note">This page has edits not yet published - only you see them, in this editor.</span>
            <button type="button" class="publish-page" @onclick="{self}.publish()"
                title="Publish the page as edited, as a new version of the site you are editing">Publish…</button>
        </div>
        <div @if="showMyPage" class="page-toolbar my-page-toolbar">
            <span class="my-page-note">This is another's page.</span>
            <a class="my-page-link" href="@{myPageHref}">Go to your page ›</a>
        </div>
        <div @if="canAdopt" class="page-toolbar adopt-toolbar">
            <span class="adopt-note">Like this page? Make a copy of it your own, showing your profile.</span>
            <button type="button" class="adopt-page" @onclick="{self}.adopt()"
                title="Copy this page, with you as its owner, into social.wiki's editor, to publish under a name of your own">Adopt this page</button>
        </div>
        <div @if="editing" class="page-toolbar editing-toolbar">
            <div class="palette-row"><span class="palette-label">Drag a widget into a column:</span>
                <span class="palette" @id="paletteEntries"></span></div>
            <div class="toolbar-actions">
            <button type="button" class="history-undo" disabled="@{cannotUndo}" @onclick="{self}.undo()"
                title="Undo (Ctrl-Z) - with Shift, undo a change to the page's code">↶ Undo</button>
            <button type="button" class="history-redo" disabled="@{cannotRedo}" @onclick="{self}.redo()"
                title="Redo (Ctrl-Y) - with Shift, redo a change to the page's code">↷ Redo</button>
            <button type="button" class="edit-source" aria-expanded="@{panelOpen}" @onclick="{self}.togglePanel()"
                title="Edit the page as source, beside it">Edit source ›</button>
            <span class="live-note">This Infusion page can be live edited now</span>
            </div>
        </div>
        <header class="masthead" @id="header"></header>
        <div class="sw-columns" @onpointerup="{self}.splitReleased({0})" @onkeyup="{self}.splitReleased({0})">
            <div class="sw-left" @id="left"></div>
            <div @if="editing" class="sw-split" @id="splitBar"></div>
            <div class="sw-right" @id="right"></div>
        </div>
    </div>
</template>

<style>
    /* The styles of social.wiki's default MyPage, as it stands - a-scratch/social.wiki/default-social-wiki-page.html -
       without those of its own bio editor, Vditor */
    * { box-sizing: border-box; }
    body { margin: 0; background: #dce8ff; color: #202048; font: 16px Arial, sans-serif; }
    a { color: #174eaf; transition: color .16s ease, background-color .16s ease, border-color .16s ease, box-shadow .16s ease; }
    a[href]:focus-visible { color: #09286f; background: #e4edff; outline: 2px solid #273e9b; outline-offset: 2px; }
    button, input { font: inherit; }
    button, .message-button { cursor: pointer; border: 2px solid #253d9b; background: #ffe0f0; color: #20316b; padding: .45rem .7rem; font-weight: bold; transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease; }
    button:disabled { opacity: .6; cursor: wait; }
    .shell { width: calc(100% - 3rem); max-width: 900px; margin: 1.5rem auto; border: 3px solid #344ca1; background: white; box-shadow: 8px 8px 0 #a8bcef; }
    .masthead { padding: 1rem 1.25rem; background: linear-gradient(90deg, #273e9b, #7549a8); color: white; border-bottom: 5px solid #f3a9d3; }
    .masthead h1 { margin: 0; font-size: 2rem; letter-spacing: -.04em; }
    .columns { display: grid; grid-template-columns: minmax(0, 240px) minmax(0, 1fr); gap: 1rem; padding: 1rem; }
    .card { border: 2px solid #819bd6; margin-bottom: 1rem; background: #fff; }
    .card h2 { margin: 0; padding: .4rem .65rem; background: #dbe5ff; color: #243d93; font-size: 1rem; border-bottom: 2px solid #819bd6; }
    .card h2.section-heading { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
    .section-heading button { padding: .15rem .4rem; border: 1px solid #819bd6; background: white; color: #243d93; font-size: .8rem; }
    .card-content { padding: .8rem; }
    .card .profile-name { font-size: 1.45rem; margin: .65rem 0 .25rem; padding: 0; border: 0; background: none; }
    .handle { color: #586287; margin: 0 0 .75rem; overflow-wrap: anywhere; }
    .avatar { position: relative; width: 100%; min-height: 12rem; display: grid; place-items: center; border: 3px solid #273e9b; background: #e7eaff; font-size: 4rem; }
    .avatar img { display: block; width: 100%; height: auto; }
    .avatar .photo-action { position: absolute; inset: 0; display: grid; place-items: center; width: 100%; padding: .5rem; border: 0; background: #273e9b33; color: white; font-size: 1rem; line-height: 1.25; text-align: center; cursor: pointer; transition: background .15s ease; }
    .avatar .photo-action span { max-width: 100%; padding: .4rem .55rem; background: #273e9be8; }
    .avatar .photo-action:focus-visible { background: #273e9b66; }
    .avatar .photo-action:focus-visible span { background: #172873; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    .profile-edit-form { display: grid; gap: .6rem; margin-top: .7rem; }
    .profile-edit-form label { font-weight: bold; }
    .profile-edit-form input, .profile-edit-form textarea { width: 100%; border: 2px solid #819bd6; padding: .4rem; }
    .profile-edit-form textarea { min-height: 7rem; resize: vertical; }
    .profile-actions { display: flex; gap: .4rem; flex-wrap: wrap; }
    .profile-delete { margin-top: .5rem; padding-top: .75rem; border-top: 1px solid #e5a6cc; }
    .profile-delete button { color: #9a1741; border-color: #9a1741; background: #fff3f7; }
    .profile-delete-confirmation p { margin: 0 0 .65rem; }
    .bio { overflow-wrap: anywhere; line-height: 1.5; }
    .bio > :first-child { margin-top: 0; }
    .bio > :last-child { margin-bottom: 0; }
    .bio img { max-width: 100%; }
    .trust-card { background: #fff3fa; border-color: #e5a6cc; }
    .trust-card h2 { background: #fbd4e9; color: #78365e; border-color: #e5a6cc; }
    .trust-card button { width: 100%; }
    .message-button { display: block; width: 100%; text-align: center; text-decoration: none; }
    .note { color: #626284; }
    .error { color: #9a1741; }
    .guestbook-form { display: flex; gap: .5rem; flex-wrap: wrap; margin: 0 0 1rem; }
    .guestbook-form input { flex: 1; min-width: 10rem; border: 2px solid #819bd6; padding: .45rem; }
    .entry { display: flex; align-items: flex-start; gap: .65rem; padding: .65rem 0; border-top: 1px dashed #aabbe0; overflow-wrap: anywhere; }
    .entry--first { border-top: 0; }
    .entry-avatar { display: grid; flex: 0 0 2.75rem; place-items: center; width: 2.75rem; height: 2.75rem; overflow: hidden; border: 1px solid #819bd6; background: #e7eaff; font-size: 1.4rem; }
    .entry-avatar[href]:focus-visible { outline: 2px solid #273e9b; outline-offset: 2px; }
    .entry-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .entry-content { min-width: 0; flex: 1; }
    .entry p { margin: .3rem 0; }
    .entry small { color: #626284; }
    .entry button { padding: .2rem .4rem; font-size: .8rem; }
    .connection-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(105px, 1fr)); gap: .6rem; }
    .connection-grid > * { min-width: 0; }
    .connection-person { display: block; position: relative; min-width: 0; padding: .45rem; border: 1px solid #aabbe0; background: #f4f7ff; color: inherit; text-align: center; text-decoration: none; }
    .connection-person[href]:focus-visible { border-color: #273e9b; background: #e7eaff; }
    .connection-photo { display: grid; place-items: center; width: 100%; aspect-ratio: 1; margin-bottom: .35rem; background: #e7eaff; font-size: 2rem; }
    .connection-photo img { max-width: 100%; max-height: 100%; width: auto; height: auto; }
    .connection-person strong { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .connection-details { position: absolute; z-index: 2; top: calc(100% + .3rem); left: 0; visibility: hidden; width: max-content; max-width: calc(100vw - 1rem); overflow: hidden; padding: .4rem .55rem; border: 2px solid #273e9b; background: white; box-shadow: 3px 3px 0 #a8bcef; color: #202048; font-size: 1rem; font-weight: bold; white-space: nowrap; text-overflow: ellipsis; pointer-events: none; }
    .connection-details span { display: block; overflow: hidden; text-overflow: ellipsis; }
    .connection-person:focus-visible .connection-details { visibility: visible; }
    .connection-editor { display: grid; gap: .6rem; }
    .connection-row, .connection-add, .connection-actions { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
    .connection-row { padding: .45rem; border: 1px solid #aabbe0; background: #f4f7ff; }
    .connection-row .connection-photo { flex: 0 0 3.25rem; width: 3.25rem; margin: 0; overflow: hidden; font-size: 1.5rem; }
    .connection-row .connection-photo img { width: 100%; height: 100%; max-height: none; object-fit: cover; }
    .connection-identity { flex: 1 1 8rem; min-width: 0; overflow-wrap: anywhere; }
    .connection-identity strong, .connection-identity small { display: block; }
    .connection-identity small { color: #586287; }
    .connection-controls { display: flex; gap: .3rem; margin-left: auto; }
    .connection-row button { padding: .2rem .4rem; }
    .connection-add input { flex: 1; min-width: 9rem; border: 2px solid #819bd6; padding: .4rem; }
    @media (hover: hover) and (pointer: fine) {
      a[href]:hover { color: #09286f; background: #e4edff; text-decoration-thickness: 2px; text-underline-offset: .15em; }
      button:not(:disabled):not(.photo-action):hover, a.message-button:hover { background: #ffd2e9; border-color: #5367b7; box-shadow: 2px 2px 0 #b9c8ef; }
      .avatar .photo-action:hover { background: #273e9b66; }
      .avatar .photo-action:hover span { background: #172873; }
      .entry-avatar[href]:hover { border-color: #273e9b; background: #d8e5ff; box-shadow: 0 0 0 3px #cbd9ff; }
      .connection-person[href]:hover { border-color: #273e9b; background: #e7eaff; box-shadow: 2px 2px 0 #c2d0f2; }
      .connection-person:hover .connection-details { visibility: visible; }
    }
    @media (prefers-reduced-motion: reduce) {
      a, button { transition: none; }
    }
    @media (max-width: 650px) {
      .shell { width: 100%; margin: 0; border-width: 0; box-shadow: none; }
      .columns { grid-template-columns: 1fr; }
      .avatar { max-width: 180px; }
    }

    /* What only the Infusion port has, in the default page's palette */
    :root { --sw-accent: #273e9b; --sw-border: #819bd6; --sw-soft: #e7eaff; --sw-pink: #ffe0f0; }
    .masthead h1 p, .masthead p { margin: 0; }
    .masthead > :not(h1) { margin: .35rem 0 0; opacity: .9; }
    .page-name { color: inherit; }
    .trust-card .card-content { padding: .65rem; }
    .trust-button[aria-pressed="true"] { background: #fbd4e9; }
    .login-button { width: 100%; }
    .friends-card:is(:hover, :focus-within) { position: relative; z-index: 2; }
    .guestbook-entries > .entry:first-child { border-top: 0; }
    .mixtape-list { display: grid; gap: .65rem; }
    .mixtape { padding: .6rem; border: 1px solid #aabbe0; background: #f4f7ff; }
    .mixtape h3 { margin: 0 0 .25rem; font-size: 1rem; overflow-wrap: anywhere; }
    .mixtape time { color: #626284; }
    .mixtape audio { display: block; width: 100%; margin-top: .5rem; }
    .mixtape > button { margin-top: .5rem; }
    .user-card .card-body > :first-child { margin-top: 0; }
    .user-card .card-body > :last-child { margin-bottom: 0; }

    /* Editing in place */
    .bio-source-pane { margin-top: .65rem; }
    .bio-source-pane .cm-editor { min-height: 8rem; max-height: 20rem; background: #fff; color: #222; font-size: .9rem; border: 1px solid var(--sw-border); }
    .avatar.drag-over { outline: 2px dashed var(--sw-accent); outline-offset: -6px; }
    .avatar label.photo-action { cursor: pointer; }
    .profile-name-input { width: 100%; font: inherit; font-size: 1.45rem; font-weight: 700; border: 2px solid var(--sw-border); padding: .2rem .4rem; }
    .card-title-input { width: 100%; font: inherit; font-weight: 700; }

    /* The page as its own model - the layout, and its editing. The split between the columns is held in the material
       sw-split, a CSS rule of its own. Each card keeps the margin beneath it which the default page gives it */
    .sw-columns { display: flex; gap: 1rem; padding: 1rem; align-items: flex-start; }
    .sw-left { flex: 0 0 240px; min-width: 0; display: grid; align-content: start; }
    .sw-right { flex: 1 1 0; min-width: 0; display: grid; align-content: start; }
    /* The bar between the columns, whose view takes the place of the element it is rendered into */
    .sw-columns > .fl-resize-bar { align-self: stretch; }
    .page-toolbar.unpublished-toolbar { background: #fff6d6; }
    .sign-in-toolbar .sign-in { margin-left: auto; }
    .page-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .6rem 1rem; border-bottom: 2px solid var(--sw-border); background: #f4f7ff; }
    .editing-toolbar { border: 2px dashed var(--sw-accent); border-width: 0 0 2px; }
    .palette { display: flex; flex-wrap: wrap; gap: .4rem; }
    /* The palette has a row of its own, and the toolbar's commands one beneath it, however wide the page */
    .palette-row { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; flex: 1 0 100%; }
    .toolbar-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; flex: 1 0 100%; }
    .live-note { font-size: .85rem; font-style: italic; color: #53608f; }
    .palette-entry { padding: .2rem .5rem; border: 1px solid var(--sw-border); background: var(--sw-soft); cursor: grab; }
    .edit-source { margin-left: auto; }
    .adopt-note { color: #586287; font-size: .9rem; }
    .adopt-page { margin-left: auto; }
    /* Whilst the page is edited, each column runs the height of the taller, with room beneath its last widget, so that
       something dragged anywhere below a column's widgets lands after them */
    .sw-editing .sw-columns { align-items: stretch; }
    .sw-editing .sw-left, .sw-editing .sw-right { padding-bottom: 6rem; }
    @media (max-width: 650px) {
      .sw-columns { flex-direction: column; }
      .sw-left, .sw-right { flex: 1 1 auto; width: 100%; }
    }

</style>
