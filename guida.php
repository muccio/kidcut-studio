<?php
/**
 * KidCut Studio - Guida illustrata per le bambine (10 anni)
 *
 * Pagina semplice, colorata e senza termini tecnici per imparare
 * a usare tutte le funzioni dell'editor in autonomia.
 */

declare(strict_types=1);
require_once __DIR__ . '/includes/config.php';
$config = load_config();
$projectTitle = $config['projectTitle'] ?? 'KidCut Studio';
?>
<!DOCTYPE html>
<html lang="it">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Guida per Registe — <?= h($projectTitle) ?></title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css">
</head>
<body class="page-guide">
    <header class="guide-topbar">
        <div class="brand">
            <span class="brand-icon" aria-hidden="true">📖✨</span>
            <div>
                <h1 class="brand-title">Guida di <?= h($projectTitle) ?></h1>
                <p class="brand-subtitle">Tutto quello che serve per montare il vostro film insieme!</p>
            </div>
        </div>
        <nav class="admin-nav" aria-label="Torna all'app">
            <a href="index.php" class="btn btn-primary">🎬 Vai all'Editor</a>
            <a href="upload.php" class="btn btn-secondary">📱 Carica da Cellulare</a>
        </nav>
    </header>

    <main class="guide-container">
        <!-- HERO DI BENVENUTO -->
        <section class="guide-hero">
            <div class="guide-hero-emoji" aria-hidden="true">🎬🦄🦋✨</div>
            <h2>Ciao Registe! Pronte a creare il vostro film?</h2>
            <p>
                Con questa app potete montare <strong>video, foto, titoli colorati e la vostra voce</strong>
                lavorando insieme a distanza, ognuna dal proprio computer!
                Ecco 7 passi super facili per diventare bravissime.
            </p>
            <div class="guide-toc" aria-label="Indice rapido">
                <a href="#passo-1">1. Carica Video &amp; Foto</a>
                <a href="#passo-2">2. La Timeline</a>
                <a href="#passo-3">3. Taglia &amp; Allunga</a>
                <a href="#passo-4">4. Titoli Colorati</a>
                <a href="#passo-5">5. Doppiaggio &amp; Mixer</a>
                <a href="#passo-6">6. Montare Insieme</a>
                <a href="#passo-7">7. Salva il Film</a>
            </div>
        </section>

        <!-- PASSO 1 -->
        <article id="passo-1" class="guide-card accent-blue">
            <div class="step-badge">1</div>
            <div class="guide-card-content">
                <h3>📱 Porta dentro i tuoi Video e le tue Foto</h3>
                <p>Puoi aggiungere foto, video e musica in <strong>due modi facilissimi</strong>:</p>
                <div class="guide-mini-grid">
                    <div class="mini-box">
                        <strong>📱 Dal Cellulare</strong>
                        <p>Clicca <strong>📱 Carica da Cellulare</strong> in alto, inquadra il <strong>QR Code</strong> con la fotocamera del telefono, scegli il tuo profilo e invia foto o video dalla galleria. Appariranno subito sul computer!</p>
                    </div>
                    <div class="mini-box">
                        <strong>💻 Dal Computer</strong>
                        <p>Clicca <strong>⬆️ Carica Video / Foto dal PC</strong> a sinistra, oppure trascina i file direttamente dentro il riquadro tratteggiato!</p>
                    </div>
                </div>
                <p class="guide-tip">💡 <strong>Trucco:</strong> Usa i pulsanti <em>Tutti · Video · Foto · Audio</em> in alto nella libreria per trovare subito quello che cerchi.</p>
            </div>
        </article>

        <!-- PASSO 2 -->
        <article id="passo-2" class="guide-card accent-purple">
            <div class="step-badge">2</div>
            <div class="guide-card-content">
                <h3>🎬 Costruisci il Film sulla Timeline</h3>
                <p>Per mettere un video o una foto nel film, clicca <strong>+ Timeline</strong> oppure trascinalo in basso sulle tracce colorate:</p>
                <div class="track-legend">
                    <div class="legend-item leg-title"><strong>✨ Titoli (Viola):</strong> le scritte che appaiono sopra il video.</div>
                    <div class="legend-item leg-video"><strong>🎬 Video &amp; Foto (Blu / Arancione):</strong> le immagini del vostro film. Se aggiungi <strong>➕ Video</strong> (V2), ciò che metti sopra copre quello sotto!</div>
                    <div class="legend-item leg-audio1"><strong>🔊 Audio A1 (Verde):</strong> quando aggiungi un video, il suo suono finisce qui da solo! Così puoi anche toglierlo o spostarlo.</div>
                    <div class="legend-item leg-audio2"><strong>🎙️ Voce / Musica A2 (Rosa):</strong> qui vanno la tua voce doppiata e le canzoni. Suona insieme ad A1!</div>
                </div>
                <p class="guide-tip">💡 <strong>Sposta dove vuoi:</strong> Afferra un blocco al centro per spostarlo a destra/sinistra o <strong>su e giù</strong> su un'altra traccia! Se ti servono più tracce, clicca <strong>➕ Video</strong> o <strong>➕ Audio</strong>.</p>
            </div>
        </article>

        <!-- PASSO 3 -->
        <article id="passo-3" class="guide-card accent-amber">
            <div class="step-badge">3</div>
            <div class="guide-card-content">
                <h3>✂️ Taglia, Accorcia, Allunga e usa il Magnete</h3>
                <ul class="guide-list">
                    <li><strong>✂️ Taglia in due:</strong> sposta la <strong>linea rossa</strong> nel punto esatto del taglio, seleziona la clip e clicca <strong>✂️ Taglia</strong> (o premi il tasto <kbd>S</kbd>).</li>
                    <li><strong>↔️ Accorcia o Allunga:</strong> trascina i <strong>bordi sinistro o destro</strong> di qualsiasi blocco! Le foto e i titoli puoi allungarli quanto vuoi!</li>
                    <li><strong>🧲 Magnete ON / OFF:</strong> quando il <strong>Magnete</strong> è acceso, i blocchi si agganciano da soli con una linea gialla così non restano buchi neri. Se vuoi spostarli liberamente, clicca <strong>🧲 Magnete</strong> (o premi <kbd>M</kbd>) per spegnerlo.</li>
                    <li><strong>🗑️ Elimina senza paura:</strong> se togli una clip dalla timeline con <strong>🗑️ Elimina</strong>, il file originale resta sempre al sicuro nella Libreria a sinistra!</li>
                </ul>
            </div>
        </article>

        <!-- PASSO 4 -->
        <article id="passo-4" class="guide-card accent-pink">
            <div class="step-badge">4</div>
            <div class="guide-card-content">
                <h3>✨ Scrivi Titoli Super Colorati</h3>
                <p>Vuoi scrivere il titolo del film, un commento divertente o i nomi finali?</p>
                <ol class="guide-steps">
                    <li>Sposta la linea rossa dove vuoi far apparire la scritta.</li>
                    <li>Clicca <strong>✨ Aggiungi Titolo</strong>.</li>
                    <li>Nel pannello <strong>🎨 Proprietà</strong> a destra scrivi il testo e scegli <strong>colore, carattere (font), dimensione, posizione</strong> (Alto, Centro o Basso) e <strong>sfondo</strong> (Trasparente, Fumetto o Schermo intero!).</li>
                </ol>
            </div>
        </article>

        <!-- PASSO 5 -->
        <article id="passo-5" class="guide-card accent-red">
            <div class="step-badge">5</div>
            <div class="guide-card-content">
                <h3>🎙️ Doppia il Video con la Tua Voce &amp; Usa il Mixer</h3>
                <p>Puoi parlare sopra il video proprio come nei cartoni animati!</p>
                <ol class="guide-steps">
                    <li>Sposta la linea rossa nel punto in cui vuoi iniziare a parlare.</li>
                    <li>Clicca <strong>🎙️ Doppiaggio (REC)</strong>: il video parte subito e tu puoi parlare guardando lo schermo!</li>
                    <li>Quando hai finito clicca <strong>⏹️ Ferma &amp; Salva</strong> (o premi <kbd>Spazio</kbd>): la tua voce appare subito sulla traccia <strong>A2</strong> nel punto esatto!</li>
                </ol>
                <div class="guide-mini-grid">
                    <div class="mini-box">
                        <strong>🎛️ Il Mixer su ogni Traccia Audio</strong>
                        <p>A sinistra di ogni traccia audio trovi 3 super poteri:</p>
                        <ul class="guide-list-compact">
                            <li><strong>M (Mute):</strong> mette muta quella traccia.</li>
                            <li><strong>S (Solo):</strong> fa sentire <em>solo</em> quella traccia.</li>
                            <li><strong>Slider Volume:</strong> alza o abbassa il volume (es. musica bassa e voce alta!).</li>
                        </ul>
                    </div>
                    <div class="mini-box">
                        <strong>🎧 Consiglio anti-eco</strong>
                        <p>Se doppi senza cuffie, lascia la spunta su <strong>🔇 Silenzia audio sotto</strong> nella barra rossa: così la tua voce viene pulitissima senza eco!</p>
                    </div>
                </div>
            </div>
        </article>

        <!-- PASSO 6 -->
        <article id="passo-6" class="guide-card accent-teal">
            <div class="step-badge">6</div>
            <div class="guide-card-content">
                <h3>👯‍♀️ Montare Insieme a Distanza</h3>
                <p>Quando siete collegate tutte e due allo stesso momento:</p>
                <ul class="guide-list">
                    <li>In alto vedete il pallino <strong>verde online</strong> della vostra amica e cosa sta facendo.</li>
                    <li>Quando la tua amica clicca su una clip, vedrai un <strong>bordo del suo colore</strong> con il suo nome sopra!</li>
                    <li>Ogni video, foto, titolo o doppiaggio che aggiungi appare <strong>subito</strong> anche sul suo schermo.</li>
                </ul>
                <p class="guide-tip">💡 <strong>Idea furba:</strong> Dividetevi i compiti! Per esempio una prepara i titoli colorati e l'altra sistema i video e le musiche!</p>
            </div>
        </article>

        <!-- PASSO 7 -->
        <article id="passo-7" class="guide-card accent-green">
            <div class="step-badge">7</div>
            <div class="guide-card-content">
                <h3>🎉 Scarica il Vostro Film Finito!</h3>
                <p>Quando il montaggio vi piace e lo avete riguardato con <strong>▶️ Play</strong>:</p>
                <ol class="guide-steps">
                    <li>Clicca <strong>🎬 Esporta Video</strong> in alto a destra.</li>
                    <li>Scrivi il nome del vostro film e lascia <strong>HD 720p</strong>.</li>
                    <li>Clicca <strong>🚀 Avvia Esportazione</strong> e aspetta che la barra arrivi al <strong>100%</strong>: il video completo si scaricherà sul computer pronto da guardare con tutta la famiglia!</li>
                </ol>
            </div>
        </article>

        <!-- TRUCCHI DA TASTIERA -->
        <section class="guide-card accent-purple">
            <div class="step-badge">⌨️</div>
            <div class="guide-card-content">
                <h3>Trucchi Segreti da Tastiera</h3>
                <div class="kbd-grid">
                    <div class="kbd-item"><kbd>Spazio</kbd><span>Play / Pausa (oppure Ferma il doppiaggio)</span></div>
                    <div class="kbd-item"><kbd>S</kbd><span>Taglia la clip alla linea rossa</span></div>
                    <div class="kbd-item"><kbd>M</kbd><span>Accendi / Spegni il Magnete</span></div>
                    <div class="kbd-item"><kbd>Canc</kbd><span>Elimina la clip selezionata</span></div>
                </div>
            </div>
        </section>

        <div class="guide-bottom-cta">
            <a href="index.php" class="btn btn-primary btn-lg">🚀 Tutto chiaro! Apri l'Editor</a>
        </div>
    </main>
</body>
</html>
