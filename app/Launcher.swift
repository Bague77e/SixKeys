import AppKit

// The 18 pt canvas keeps the click target unchanged. Align the 16 × 12 pt
// silhouette and individual keycaps to the Retina pixel grid.
func keypadIcon(_ active: Bool) -> NSImage {
    let image = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { _ in
        NSColor.black.setFill()
        let shape = NSBezierPath()
        shape.windingRule = .evenOdd
        func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ radius: CGFloat) {
            let box = NSRect(x: x, y: y, width: w, height: h)
            shape.append(NSBezierPath(roundedRect: box, xRadius: radius, yRadius: radius))
        }
        rect(1, 3, 16, 12, 3)
        rect(2.25, 4.25, 13.5, 9.5, 1.85)
        if active {
            for y: CGFloat in [5.5, 10] {
                for x: CGFloat in [4, 8, 12] {
                    rect(x, y, 2, 2.5, 0.65)
                }
            }
        } else {
            rect(6.5, 6.5, 1.5, 5, 0.65)
            rect(10, 6.5, 1.5, 5, 0.65)
        }
        shape.fill()
        return true
    }
    image.isTemplate = true
    image.accessibilityDescription = active ? "SixKeys active" : "SixKeys paused"
    return image
}

import ServiceManagement

let files = FileManager.default
let home = files.homeDirectoryForCurrentUser
let support = home.appendingPathComponent("Library/Application Support/SixKeys2")
let defaults = UserDefaults.standard
let chatID = "com.openai.codex"
let inputID = "it.focusense.input-app"
func installedApp(_ id: String) -> URL? {
    guard let url = NSRunningApplication.runningApplications(withBundleIdentifier: id).first?.bundleURL
            ?? ws.urlForApplication(withBundleIdentifier: id),
          Bundle(url: url)?.bundleIdentifier == id else { return nil }
    return url
}
var inApplications: Bool {
    let directory = Bundle.main.bundleURL.deletingLastPathComponent().resolvingSymlinksInPath().path
    return ["/Applications", home.appendingPathComponent("Applications").path].contains(directory)
}
enum SetupError: Error { case login }
// Resolve one explicit user action. A missing service may be reported as
// notFound before the first registration or just after replacing the app.
enum LoginAction: Equatable { case register, unregister, settings, none }
func loginAction(_ status:SMAppService.Status, _ desired:Bool) -> LoginAction {
    if desired {
        if status == .enabled { return .none }
        if status == .requiresApproval { return .settings }
        return .register
    }
    return status == .enabled || status == .requiresApproval ? .unregister : .none
}
struct LoginLaunch {
    var legacy: Bool { files.fileExists(atPath:home.appendingPathComponent("Library/LaunchAgents/local.sixkeys.inputkit.plist").path) }
    func enabled() throws -> Bool {
        guard inApplications && !legacy else { throw SetupError.login }
        return SMAppService.mainApp.status == .enabled
    }
    func setEnabled(_ desired: Bool) throws {
        guard inApplications && !legacy else { throw SetupError.login }
        let service = SMAppService.mainApp
        let action = loginAction(service.status,desired)
        do {
            switch action {
            case .register: try service.register()
            case .unregister: try service.unregister()
            case .settings, .none: break
            }
        } catch {
            if desired && service.status == .enabled { return }
            if service.status != .requiresApproval { throw error }
        }
        // The system may publish the login item just after register returns.
        for _ in 0..<8 {
            let state = service.status
            if desired && state == .enabled { return }
            if !desired && (state == .notRegistered || state == .notFound) { return }
            if desired && state == .requiresApproval { break }
            Thread.sleep(forTimeInterval:0.06)
        }
        throw SetupError.login
    }
}

func checkedLink(_ target:String) -> URL? {
    guard let u=URL(string:target),UUID(uuidString:u.lastPathComponent) != nil,
          u.user==nil,u.password==nil,u.port==nil,u.fragment==nil else{return nil}
    if target=="https://chatgpt.com/c/"+u.lastPathComponent {return u}
    if target.hasPrefix("https://chatgpt.com/g/"),
       target.range(of:"^https://chatgpt[.]com/g/g-p-[a-f0-9]{32}(-[a-zA-Z0-9_-]{1,160})?/c/[a-fA-F0-9-]{36}\\z",options:.regularExpression) != nil {return u}
    let base="codex://threads/"+u.lastPathComponent
    if target==base {return u}
    guard target.hasPrefix(base+"?hostId=remote-control%3Aenv_"),
          target.dropFirst((base+"?hostId=remote-control%3Aenv_").count).range(of:"^[a-zA-Z0-9_-]+$",options:.regularExpression) != nil else{return nil}
    return u
}
func verifyLocalHelpers(){
        precondition(loginAction(.notRegistered,true) == .register)
        precondition(loginAction(.notFound,true) == .register)
        precondition(loginAction(.enabled,true) == .none)
        precondition(loginAction(.requiresApproval,true) == .settings)
        precondition(loginAction(.enabled,false) == .unregister)
        precondition(loginAction(.requiresApproval,false) == .unregister)
        precondition(loginAction(.notRegistered,false) == .none)
        print("PASS login item registration, approval and disable decisions")
        let id="12345678-1234-1234-1234-123456789abc"
        precondition(checkedLink("https://chatgpt.com/c/"+id) != nil)
        let project="https://chatgpt.com/g/g-p-"+String(repeating:"a",count:32)
        for suffix in ["","-sample-project"] {
            let link=project+suffix+"/c/"+id
            precondition(checkedLink(link)?.absoluteString==link)
            precondition(checkedLink(link+"?redirect=bad")==nil)
            precondition(checkedLink(link+"#fragment")==nil)
        }
        precondition(checkedLink(project+"/../c/"+id)==nil)
        precondition(checkedLink(project+"-%2Fother/c/"+id)==nil)
        print("PASS project conversation links and rejection of malformed paths")
        precondition(checkedLink("codex://threads/"+id+"?hostId=remote-control%3Aenv_demo") != nil)
        precondition(checkedLink("https://chatgpt.com/c/"+id+"?redirect=bad")==nil)
        precondition(checkedLink("codex://threads/"+id+"?hostId=bad")==nil)
        print("PASS strict conversation URL validation")
}
if CommandLine.arguments.contains("--verify-local") {verifyLocalHelpers();exit(0)}
let ws = NSWorkspace.shared
let app = NSApplication.shared

// In an inactive status-menu window AppKit desaturates even a live
// NSSwitch. Tint only its on-track. Keep the native thumb, hit testing,
// accessibility, keyboard controls, and off state.
final class LoginAccentTrack: NSView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override var allowsVibrancy: Bool { false }
    override func draw(_ dirtyRect: NSRect) {
        let h = bounds.height
        let radius = h / 2
        let track = NSBezierPath(roundedRect: bounds, xRadius: radius, yRadius: radius)
        let inset = max(1, h / 10)
        let width = min(bounds.width - inset * 2, h * 1.34)
        let thumb = NSRect(x: bounds.maxX - inset - width, y: inset,
                           width: width, height: h - 2 * inset)
        track.windingRule = .evenOdd
        track.append(NSBezierPath(roundedRect: thumb, xRadius: thumb.height/2, yRadius: thumb.height/2))
        NSColor.controlAccentColor.setFill()
        track.fill()
    }
    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        needsDisplay = true
    }
}

// NSMenu expands this view to the width of the longest menu entry.
// Keep the switch anchored to the trailing edge, including on title changes.
final class LoginSwitchRow: NSView {
    let label = NSTextField(labelWithString: "Launch at Login")
    let toggle = NSSwitch(frame: .zero)
    let accent = LoginAccentTrack(frame: .zero)
    var onChange: ((Bool) -> Void)?
    private var pressed = false

    init() {
        super.init(frame: NSRect(x: 0, y: 0, width: 226, height: 24))
        autoresizingMask = [.width]
        label.font = NSFont.menuFont(ofSize: 0)
        label.lineBreakMode = .byTruncatingTail
        label.setAccessibilityElement(false)
        toggle.controlSize = .mini
        toggle.setAccessibilityLabel("Launch at Login")
        toggle.target = self
        toggle.action = #selector(switchChanged(_:))
        addSubview(label)
        addSubview(toggle)
        accent.setAccessibilityElement(false)
        accent.isHidden = true
        addSubview(accent)
    }
    required init?(coder: NSCoder) { return nil }

    override func layout() {
        super.layout()
        let size = toggle.intrinsicContentSize
        toggle.frame = NSRect(x: bounds.maxX - 16 - size.width,
                              y: floor(bounds.midY - size.height / 2),
                              width: size.width, height: size.height)
        accent.frame = toggle.frame
        let h = label.intrinsicContentSize.height
        label.frame = NSRect(x: 14, y: floor(bounds.midY - h / 2),
                             width: max(0, toggle.frame.minX - 24), height: h)
    }
    func show(_ enabled: Bool?, busy: Bool) {
        label.stringValue = enabled == nil ? "Launch at Login (Unavailable)" : "Launch at Login"
        label.textColor = enabled == nil ? .disabledControlTextColor : .labelColor
        toggle.isEnabled = enabled != nil && !busy
        let position: NSControl.StateValue = enabled == true ? .on : .off
        if toggle.state != position {
            if busy && window != nil { toggle.animator().state = position }
            else { toggle.state = position }
        }
        accent.isHidden = enabled != true || busy
        accent.needsDisplay = true
        needsLayout = true
    }
    @objc private func switchChanged(_ sender: NSSwitch) {
        onChange?(sender.state == .on)
    }
    override func hitTest(_ point: NSPoint) -> NSView? {
        // A menu may consume a nested switch's mouse-up while tracking.
        // Use the same click target for the label, thumb and decorative track.
        return super.hitTest(point) == nil ? nil : self
    }
    override func mouseDown(with event: NSEvent) { pressed = toggle.isEnabled }
    override func mouseUp(with event: NSEvent) {
        defer { pressed = false }
        if pressed && toggle.isEnabled && bounds.contains(convert(event.locationInWindow, from: nil)) {
            onChange?(toggle.state != .on)
        }
    }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if window == nil { pressed = false }
    }
}

// Colored non-template images keep menu status separate from the title and
// preserve the original palette when macOS draws a selected row.
enum ChatIndicator: String, CaseIterable {
    case working, unread, attention, error, idle
    var color: NSColor {
        switch self {
        case .working: return .systemBlue
        case .unread: return .systemGreen
        case .attention: return .systemOrange
        case .error: return .systemRed
        case .idle: return .systemGray
        }
    }
    var label: String {
        switch self {
        case .working: return "Running"
        case .unread: return "New reply"
        case .attention: return "Needs input"
        case .error: return "Error"
        case .idle: return "Idle"
        }
    }
    func icon() -> NSImage {
        let image = NSImage(size:NSSize(width:14,height:14),flipped:false){ rect in
            self.color.setFill()
            NSBezierPath(ovalIn:rect.insetBy(dx:3.5,dy:3.5)).fill()
            return true
        }
        image.isTemplate=false
        image.accessibilityDescription=label
        return image
    }
}
final class Agent: NSObject, NSApplicationDelegate, NSMenuDelegate {
    let item = NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
    let menu = NSMenu()
    var login = LoginLaunch()
    let loginQueue = DispatchQueue(label: "local.sixkeys.login", qos: .userInitiated)
    let loginItem = NSMenuItem(title: "Launch at Login", action: nil, keyEquivalent: "")
    private(set) lazy var loginRow: LoginSwitchRow = {
        let row = LoginSwitchRow()
        row.onChange = { [weak self] enabled in self?.refreshLogin(change: enabled) }
        loginItem.view = row
        return row
    }()
    var loginEnabled: Bool?
    var pendingLogin: Bool?
    var loginChangeFailed = false
    var changingLogin = false
    var loginRevision = 0
    let runningIcon=keypadIcon(true), pausedIcon=keypadIcon(false)
    let child = Process(), out = Pipe(), commands = Pipe()
    var currentLayer:Int?,boundLayer:Int?,originalLayer:Int?
    var code="startup", reason="", rows=[[String:Any]]()
    var stopping=false, buffer=Data()
    let messages = [
        "install":"Move SixKeys to Applications", "setup":"Welcome to SixKeys",
        "preview":"Sample Conversations · Offline", "dependencies":"Install ChatGPT and Input",
        "create":"Ready to add a separate layer", "bind":"Matching SixKeys layer found",
        "selectNative":"Select the original Codex layer in Input", "empty":"Open a conversation in ChatGPT",
        "profile":"Select the paired device and profile", "busy":"Input is busy · Try again",
        "authFile":"Cannot save Input access · Check local storage", "restore":"Check the original layer in Input",
        "startup": "Starting SixKeys…", "input": "Cannot connect to Input · Retrying…",
        "device": "Waiting for Creator Micro 2…", "auth": "Input access required",
        "approve": "Allow SixKeys in Input", "adding": "Adding SixKeys layer…",
        "active": "Recent Conversations", "locked": "Screen locked",
        "other": "Another layer is active", "native": "Native Codex",
        "settings": "Select Recent in Codex Micro settings",
        "missing": "SixKeys layer not found", "switch": "Switching to SixKeys…",
        "ambiguous": "Paused · Multiple devices detected",
        "error": "Paused", "stopped": "Stopped"
    ]
    var statusText: String {
        let hints = [
            "changed": "Key bindings changed", "duplicate": "Multiple matching layers",
            "original": "Codex layer not found", "layout": "Codex layout changed",
            "account": "Account unavailable", "storage": "Cannot read Input settings",
            "device": "Device unavailable", "full": "No free layers",
            "database":"Open ChatGPT to initialize storage", "schema":"Check desktop storage compatibility",
            "config":"Open Codex Micro settings first", "unavailable": "Service unavailable", "Node": "Reinstall SixKeys"
        ]
        let layer = currentLayer.map { "Layer \($0) · " } ?? ""
        let detail = reason.isEmpty ? "" : " · " + (hints[reason] ?? reason)
        return layer + (messages[code] ?? "Unavailable") + detail
    }
    func send(_ s:String) {
        guard child.isRunning else{return}
        try? commands.fileHandleForWriting.write(contentsOf:Data((s+"\n").utf8))
    }
    var preview = false, screenLocked = false, showingAlert = false
    var offer:String?, restoreVerified:Bool?
    var setupAllowed:Bool { defaults.bool(forKey:"SixKeysConsentV1") }
    var paused:Bool { defaults.bool(forKey:"NativeMode") }
    @discardableResult func alert(_ title:String,_ detail:String,_ action:String="OK",cancel:Bool=false)->Bool{
        guard !showingAlert else{return false}
        showingAlert=true
        defer{showingAlert=false}
        let panel=NSAlert()
        panel.messageText=title
        panel.informativeText=detail
        panel.addButton(withTitle:action)
        if cancel {panel.addButton(withTitle:"Cancel").keyEquivalent="\u{1b}"}
        app.activate(ignoringOtherApps:true)
        return panel.runModal() == .alertFirstButtonReturn
    }
    func launchInput(show:Bool=false){
        guard let input=installedApp(inputID) else{
            if show {alert("Install Work Louder Input","Install and open Input, then connect your Creator Micro 2.")}
            return
        }
        if !show && !NSRunningApplication.runningApplications(withBundleIdentifier:inputID).isEmpty{return}
        let cfg=NSWorkspace.OpenConfiguration()
        cfg.activates=show; cfg.createsNewApplicationInstance=false; cfg.hides = !show
        if !show { cfg.arguments=["--autostart"] }
        cfg.promptsUserIfNeeded=false
        ws.openApplication(at:input,configuration:cfg){ [weak self] _,error in
            if error != nil {DispatchQueue.main.async {self?.reason="Could not open Input"}}
        }
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{
        guard !stopping, !preview, !showingAlert else {return false}
        if !inApplications {item.button?.performClick(nil)}
        else if !setupAllowed {setup()}
        else if code=="auth" {offerAccess()}
        else if code=="input" {enable()}
        else {launchInput(show:true)}
        return false
    }
    func offerAccess(){
        guard !paused, !screenLocked, !stopping, code=="auth" else {return}
        if alert("Allow SixKeys in Input", "Choose Approve in Input to reconnect. SixKeys saves the authorization in a local file for your Mac account. Your existing layer stays in place.", "Request Input Access",cancel:true),code=="auth" {enable()}
    }
    @objc func setup(){
        guard inApplications else{
            if alert("Move SixKeys to Applications","To connect your keyboard, quit SixKeys, drag it to Applications, then open the installed copy. You can try the menu now with six fictional conversations.","Preview Sample Chats",cancel:true){demo()}
            return
        }
        guard installedApp(chatID) != nil, installedApp(inputID) != nil else {
            alert("Install ChatGPT and Input","Open the unified ChatGPT desktop app and Work Louder Input on this Mac. Sign in, open a conversation and choose Recent in Codex Micro settings.")
            return
        }
        guard alert("Connect SixKeys to Input?", """
        Use one Creator Micro 2. Select its original Codex layer and set the conversation source to Recent.

        SixKeys reads local conversation titles, activity, read status, settings and portions of ChatGPT and Input logs. Titles appear in this menu. Input grants keyboard access. SixKeys saves the token in a local file for your Mac account.

        New layers require a separate confirmation. SixKeys saves a local device backup before adding a layer. An existing binding on this Mac can resume automatically.
        ""","Connect to Input",cancel:true) else{return}
        defaults.set(true,forKey:"SixKeysConsentV1")
        defaults.set(false,forKey:"NativeMode")
        start(request:true)
    }
    @objc func demo(){
        if preview {preview=false;code = !inApplications ? "install" : paused ? "native":"setup";rows=[];return}
        preview=true;code="preview"
        rows=zip(["Plan a weekend hike","Review the launch notes","Check contrast","Run the test suite","Draft a recipe","Sketch a new icon"],
                 ["working","unread","attention","error","idle","idle"]).map{["title":$0.0,"status":$0.1]}
    }
    @objc func demoClick(_ sender:NSMenuItem){
        if rows.indices.contains(sender.tag){rows[sender.tag]["status"]="idle"}
    }
    func applicationDidFinishLaunching(_ note:Notification) {
        signal(SIGPIPE, SIG_IGN)
        if NSRunningApplication.runningApplications(withBundleIdentifier:"local.sixkeys.inputkit").count>1{app.terminate(nil);return}
        item.button?.image=pausedIcon
        menu.delegate=self; item.menu=menu
        if CommandLine.arguments.contains("--smoke-test"){smokeTest();return}
        refreshLogin()
        let center=ws.notificationCenter
        center.addObserver(self,selector:#selector(activated(_:)),name:NSWorkspace.didActivateApplicationNotification,object:nil)
        center.addObserver(self,selector:#selector(wake),name:NSWorkspace.didWakeNotification,object:nil)
        center.addObserver(self,selector:#selector(lock),name:NSWorkspace.screensDidSleepNotification,object:nil)
        center.addObserver(self,selector:#selector(unlock),name:NSWorkspace.screensDidWakeNotification,object:nil)
        let dc=DistributedNotificationCenter.default()
        dc.addObserver(self,selector:#selector(lock),name:Notification.Name("com.apple.screenIsLocked"),object:nil)
        dc.addObserver(self,selector:#selector(unlock),name:Notification.Name("com.apple.screenIsUnlocked"),object:nil)
        if CommandLine.arguments.contains("--demo"){demo();return}
        if !inApplications {code="install";setup();return}
        if !setupAllowed {code="setup";setup();return}
        if paused {code="native";return}
        start(request:false)
        if code=="auth" && SMAppService.mainApp.status != .enabled {offerAccess()}
    }
    func start(request:Bool){
        guard !stopping,setupAllowed,inApplications,!child.isRunning else{return}
        guard child.processIdentifier == 0 else {alert("Reopen SixKeys","Quit and open SixKeys again to restart its helper.");return}
        guard installedApp(chatID) != nil, installedApp(inputID) != nil else {code="dependencies";return}
        if !request && !files.fileExists(atPath:support.appendingPathComponent("input-access.json").path) {
            code="auth";return
        }
        let begin=["request":request]
        guard let resources=Bundle.main.resourceURL,let bin=Bundle.main.executableURL?.deletingLastPathComponent() else{return}
        let node=bin.appendingPathComponent("node")
        guard files.isExecutableFile(atPath:node.path) else{code="error";reason="Node";return}
        code="startup";reason=""
        launchInput(show:request)
        child.executableURL=node
        child.arguments=["--no-warnings",resources.appendingPathComponent("service.mjs").path]
        child.currentDirectoryURL=resources
        child.environment=["HOME":home.path,"PATH":"/usr/bin:/bin","LANG":"en_US.UTF-8"]
        child.standardInput=commands;child.standardOutput=out;child.standardError=FileHandle.nullDevice
        out.fileHandleForReading.readabilityHandler={ [weak self] fh in
            let bytes=fh.availableData
            if bytes.isEmpty {fh.readabilityHandler=nil;return}
            DispatchQueue.main.async {self?.consume(bytes)}
        }
        child.terminationHandler={ [weak self] _ in
            DispatchQueue.main.async {
                guard let self=self else{return}
                if self.stopping{DispatchQueue.main.asyncAfter(deadline:.now()+0.15){self.finishQuit()}}
                else{self.code="error";self.reason="Service stopped · Reopen SixKeys";self.rows=[];self.item.button?.image=self.pausedIcon}
            }
        }
        do{try child.run()}catch{code="error";reason="Could not start service";return}
        if screenLocked {send("lock")}
        front()
        if let bytes=try? JSONSerialization.data(withJSONObject:begin){send("begin "+String(decoding:bytes,as:UTF8.self))}
    }
    @objc func activated(_ notification: Notification) {
        let active = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
        send((active ?? ws.frontmostApplication)?.bundleIdentifier == chatID ? "front":"back")
    }
    func front(){send(ws.frontmostApplication?.bundleIdentifier == chatID ? "front":"back")}
    @objc func wake(){front();send("wake")}
    @objc func lock(){screenLocked=true;rows=[];menu.cancelTracking();send("lock")}
    @objc func unlock(){screenLocked=false;send("unlock");front()}
    func consume(_ data:Data){
        buffer.append(data)
        while let i=buffer.firstIndex(of:10){
            let line=buffer[..<i];buffer.removeSubrange(...i)
            guard let event=(try? JSONSerialization.jsonObject(with:line)) as? [String:Any] else{continue}
            if let target=event["url"] as? String {
                guard !screenLocked,!paused,!stopping,let u=checkedLink(target),
                      let chat=installedApp(chatID) else{continue}
                // Focus can change while resolving a new conversation or draining the pipe.
                let foregroundOnly = (event["foregroundOnly"] as? Bool) == true
                if foregroundOnly && ws.frontmostApplication?.bundleIdentifier != chatID {front();continue}
                let cfg=NSWorkspace.OpenConfiguration();cfg.activates = !foregroundOnly;cfg.createsNewApplicationInstance=false
                ws.open([u],withApplicationAt:chat,configuration:cfg){ [weak self] running,error in
                    if error != nil || running?.bundleIdentifier != "com.openai.codex" { DispatchQueue.main.async {self?.send("failed")} }
                }
            } else {
                offer=event["offer"] as? String
                restoreVerified=event["restored"] as? Bool
                code=event["code"] as? String ?? "error";reason=event["reason"] as? String ?? ""
                currentLayer=event["layer"] as? Int
                boundLayer=event["bound"] as? Int
                originalLayer=event["original"] as? Int
                rows=screenLocked ? [] : event["items"] as? [[String:Any]] ?? []
                let active = code == "active"
                let icon = active ? runningIcon : pausedIcon
                if item.button?.image !== icon { item.button?.image=icon }
                item.button?.toolTip = "SixKeys · " + statusText
            }
        }
    }
    private let indicators = Dictionary(uniqueKeysWithValues: ChatIndicator.allCases.map{($0,$0.icon())})
    @discardableResult
    func add(_ name:String,_ action:Selector?=nil,_ tag:Int=0, to group:NSMenu?=nil) -> NSMenuItem {
        let option=NSMenuItem(title:name,action:action,keyEquivalent:"")
        option.target=self;option.tag=tag
        if action == #selector(jump(_:)),rows.indices.contains(tag){option.representedObject=rows[tag]["id"]}
        (group ?? menu).addItem(option)
        return option
    }
    func menuNeedsUpdate(_ menu:NSMenu){
        menu.removeAllItems()
        add(statusText)
        for (i,row) in rows.enumerated(){
            let name=(row["title"] as? String ?? "").replacingOccurrences(of:"\n",with:" ")
            let title = name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Untitled Conversation" : name
            let status=ChatIndicator(rawValue:row["status"] as? String ?? "") ?? .idle
            let option=add("\(i+1)   "+String(title.prefix(36)),preview ? #selector(demoClick(_:)) : #selector(jump(_:)),i)
            option.image=indicators[status]
            #if compiler(>=6.4)
            // AppKit can hide ordinary icons. These dots carry the conversation state.
            if #available(macOS 27.0, *) { option.preferredImageVisibility = .visible }
            #endif
            option.setAccessibilityLabel("\(i+1), \(title), \(status.label)")
        }
        menu.addItem(.separator())
        if preview {
            add("End Preview",#selector(demo))
            add("Quit SixKeys",#selector(stop))
            return
        }
        if !setupAllowed || !inApplications {
            add(inApplications ? "Set Up SixKeys…" : "How to Install…",#selector(setup))
            add("Preview with Sample Chats",#selector(demo))
        } else {
            let inputMenu=NSMenu(title:"Input")
            add("Input").submenu=inputMenu
            add("Open Input",#selector(showInput),to:inputMenu)
            let destination=boundLayer.map{" (Layer \($0))"} ?? ""
            if offer != nil {
                add(code=="bind" ? "Use Existing SixKeys Layer…" : "Add SixKeys Layer…",#selector(bindLayer),to:inputMenu)
            }else if code=="auth" || code=="authFile" {add("Request Input Access",#selector(enable),to:inputMenu)}
            else if code=="active" {add("Rescan for SixKeys Layer",#selector(enable),to:inputMenu)}
            else if code != "adding" && code != "approve" && code != "locked" {
                add(boundLayer == nil && !paused ? "Retry Setup" : "Switch to SixKeys"+destination,#selector(enable),to:inputMenu)
            }
            if child.isRunning && code != "native" {
                add("Switch to Native Codex"+(originalLayer.map{" (Layer \($0))"} ?? ""),#selector(native),to:inputMenu)
            }
            menu.addItem(.separator())
            renderLogin()
            menu.addItem(loginItem)
            if login.legacy {add("Remove the old login agent first")}
            if loginChangeFailed { add("Review Login Items…",#selector(loginSettings)) }
        }
        add(child.isRunning ? "Quit and Restore Codex":"Quit SixKeys",#selector(stop))
    }
    func renderLogin() {
        let ready = loginEnabled != nil && !changingLogin
        loginRow.show(pendingLogin ?? loginEnabled, busy: changingLogin)
        loginItem.title = loginEnabled == nil ? "Launch at Login (Unavailable)" : "Launch at Login"
        loginItem.target = self
        loginItem.action = ready ? #selector(toggleLogin(_:)) : nil
        loginItem.isEnabled = ready
    }
    func menuWillOpen(_ menu: NSMenu) { refreshLogin() }
    func refreshLogin(change: Bool? = nil) {
        guard !changingLogin else { return }
        if let change, change == loginEnabled { renderLogin();return }
        loginRevision += 1
        let revision = loginRevision
        pendingLogin = change
        changingLogin = change != nil
        if changingLogin { renderLogin() }
        loginQueue.async { [weak self, login] in
            let actual: Bool?
            let failed: Bool
            do {
                if let desired = change {
                    try login.setEnabled(desired)
                    actual = desired
                } else {
                    actual = try login.enabled()
                }
                failed = false
            } catch {
                actual = change == nil ? nil : try? login.enabled()
                failed = change != nil
            }
            RunLoop.main.perform(inModes: [.default, .eventTracking]) { [weak self] in
                guard let self, self.loginRevision == revision else { return }
                self.loginEnabled = actual
                self.pendingLogin = nil
                self.changingLogin = false
                if change != nil || actual == true { self.loginChangeFailed = failed }
                self.renderLogin()
                if failed && change == true {
                    self.menu.cancelTracking()
                    SMAppService.openSystemSettingsLoginItems()
                }
            }
        }
    }
    @objc func toggleLogin(_ sender: NSMenuItem) {
        guard sender === loginItem, let enabled = loginEnabled else { return }
        refreshLogin(change: !enabled)
    }
    @objc func showInput(){launchInput(show:true)}
    @objc func loginSettings(){SMAppService.openSystemSettingsLoginItems()}
    @objc func bindLayer(){
        guard let id=offer,!screenLocked else{return}
        let existing=code=="bind"
        let detail=existing ? "Use the matching layer in this profile for conversation keys. The original Codex layer stays intact." :
            (code=="missing" ? "A previous binding is missing. If an earlier request timed out, check Input for a pending or renamed layer and wait for it to finish first.\n\n":"") +
            "SixKeys will save a private backup of this device configuration, add one layer in the selected profile, and select it. The original Codex layer stays intact. To undo this, switch back to Native Codex, then delete only the SixKeys layer in Input."
        if alert(existing ? "Use the SixKeys layer?" : "Add a SixKeys layer?",detail,existing ? "Use Layer":"Add Layer",cancel:true),
           id==offer && !screenLocked {send("confirm "+id)}
    }
    @objc func enable(){
        defaults.set(false,forKey:"NativeMode")
        let request=code=="auth" || code=="authFile" || code=="input"
        if !child.isRunning {start(request:request);return}
        launchInput(show:request);send("enable")
    }
    @objc func native(){defaults.set(true,forKey:"NativeMode");rows=[];send("native")}
    @objc func jump(_ sender:NSMenuItem){if !screenLocked,let id=sender.representedObject as? String {send("slot \(sender.tag) \(id)")}}
    @objc func stop(){app.terminate(nil)}
    func finishQuit(){
        guard stopping else{return}
        stopping=false
        if restoreVerified != true {
            alert("Check your keyboard layer","Open Input and select the original Codex layer manually.")
        }
        app.reply(toApplicationShouldTerminate:true)
    }
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply{
        if changingLogin {loginQueue.sync {}}
        if !child.isRunning{return .terminateNow}
        stopping=true;send("quit")
        DispatchQueue.main.asyncAfter(deadline:.now()+8){[weak self] in
            guard let self,self.stopping,self.child.isRunning else{return}
            self.child.terminate()
            DispatchQueue.main.asyncAfter(deadline:.now()+3){
                if self.stopping && self.child.isRunning {kill(self.child.processIdentifier,SIGKILL)}
            }
        }
        return .terminateLater
    }
    func smokeTest(){
        verifyLocalHelpers()
        demo();menuNeedsUpdate(menu)
        precondition(rows.count==6 && !child.isRunning)
        for option in menu.items[1...6] {
            precondition(option.image?.size == NSSize(width:14,height:14))
            precondition(option.image?.isTemplate == false)
            #if compiler(>=6.4)
            if #available(macOS 27.0, *) { precondition(option.preferredImageVisibility == .visible) }
            #endif
        }
        demoClick(menu.items[2]);precondition(rows[1]["status"] as? String=="idle")
        print("PASS AppKit preview")
        exit(0)
    }
}
let delegate=Agent()
app.setActivationPolicy(.accessory)
app.delegate=delegate
app.run()
