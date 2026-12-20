import XCTest

/// Pré-visualização da sessão ao vivo.
/// Executa os passos de `.preview/steps.txt` (passados pela variável de ambiente
/// PREVIEW_STEPS, separados por ';') e guarda um print a cada `shot`.
///
/// Comandos:
///   launch:<argumentos>   abre o app no modo demonstração (+ argumentos extras)
///   dark                  o próximo launch abre em modo escuro
///   tab:<id>              toca numa aba (ex.: tab.hoje, tab.registrar)
///   tap:<id>              toca num elemento pelo identificador
///   label:<texto>         toca num botão pelo texto
///   type:<id>:<texto>     digita num campo
///   up / down             rola a tela
///   back                  volta (botão de voltar ou fecha a folha)
///   wait:<segundos>       espera
///   shot:<nome>           tira um print
@MainActor
final class LivePreviewUITests: XCTestCase {
    private var app = XCUIApplication()
    private var counter = 0
    private var darkNext = false

    func testLivePreview() {
        continueAfterFailure = true
        let raw = ProcessInfo.processInfo.environment["PREVIEW_STEPS"] ?? "launch:--ui-testing-prompt14-loaded;wait:3;shot:hoje"
        let steps = raw.split(separator: ";").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty && !$0.hasPrefix("#") }
        for step in steps { run(step) }
        if counter == 0 { shot("final") }
        app.terminate()
    }

    private func run(_ step: String) {
        let parts = step.split(separator: ":", maxSplits: 1).map(String.init)
        let cmd = parts[0].lowercased(), arg = parts.count > 1 ? parts[1] : ""
        switch cmd {
        case "launch":
            app.terminate()
            app = XCUIApplication()
            app.launchArguments = ["--ui-testing"] + arg.split(separator: " ").map(String.init)
                + ["-AppleLanguages", "(pt-BR)", "-AppleLocale", "pt_BR"]
            if darkNext { app.launchArguments += ["-AppleInterfaceStyle", "Dark"]; darkNext = false }
            app.launch()
            _ = app.descendants(matching: .any)["navigation.tab-bar"].firstMatch.waitForExistence(timeout: 20)
        case "dark": darkNext = true
        case "tab":
            let button = app.descendants(matching: .any)["navigation.tab-bar"].firstMatch.buttons[arg]
            if button.waitForExistence(timeout: 8) { button.tap() } else { note("aba não encontrada: \(arg)") }
            pause(1.5)
        case "tap":
            let element = app.descendants(matching: .any)[arg].firstMatch
            guard element.waitForExistence(timeout: 8) else { note("elemento não encontrado: \(arg)"); return }
            if !element.isHittable { app.swipeUp(velocity: .slow) }
            element.tap(); pause(1.5)
        case "label":
            let button = app.buttons[arg].firstMatch
            if button.waitForExistence(timeout: 8) { button.tap() } else { note("botão não encontrado: \(arg)") }
            pause(1.5)
        case "type":
            let p = arg.split(separator: ":", maxSplits: 1).map(String.init)
            let field = app.descendants(matching: .any)[p[0]].firstMatch
            guard field.waitForExistence(timeout: 8) else { note("campo não encontrado: \(p[0])"); return }
            field.tap(); field.typeText(p.count > 1 ? p[1] : ""); pause(1)
        case "up": app.swipeUp(velocity: .slow); pause(1)
        case "down": app.swipeDown(velocity: .slow); pause(1)
        case "back":
            let back = app.navigationBars.buttons.allElementsBoundByIndex
                .filter { $0.isHittable }.min(by: { $0.frame.minX < $1.frame.minX })
            if let back, back.frame.minX < 80 { back.tap() } else { app.swipeDown(velocity: .fast) }
            pause(1.5)
        case "wait": pause(TimeInterval(arg) ?? 1)
        case "shot": shot(arg.isEmpty ? "tela" : arg)
        default: note("comando desconhecido: \(step)")
        }
    }

    private func shot(_ name: String) {
        counter += 1
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = String(format: "live-%02d-%@", counter, name)
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func note(_ text: String) {
        let attachment = XCTAttachment(string: text)
        attachment.name = "aviso"
        attachment.lifetime = .keepAlways
        add(attachment)
        print("PREVIEW-AVISO: \(text)")
    }

    private func pause(_ seconds: TimeInterval) {
        RunLoop.current.run(until: Date().addingTimeInterval(seconds))
    }
}
