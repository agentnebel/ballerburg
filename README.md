# Ballerburg – Block-Edition

Browser-Hommage an [Ballerburg](https://de.wikipedia.org/wiki/Ballerburg) (Eckhard Kruse, Atari ST, 1987) im Block-Look.
Zwei Burgen, zwei Spieler an einer Tastatur, abwechselnd schießen. Wer den gegnerischen König trifft oder alle Kanonen zerstört, gewinnt.

**Spielen:** https://agentnebel.github.io/ballerburg/

| | Rot (links) | Blau (rechts) |
|---|---|---|
| Winkel | W / S | ↑ / ↓ |
| Kraft | A / D | ← / → |
| Kanone wechseln | Q | Shift rechts |
| Feuer | Leertaste | Enter |

Wind ändert sich jede Runde; der Pfeil zeigt die Windrichtung. Blöcke werden zerstört, König und Kanonen stürzen nach. `M` = Ton an/aus. Auf dem Handy teilen sich beide Spieler die Touch-Steuerung unter dem Spielfeld.

Das Spiel läuft ohne Build-Schritt. Für den Browsertest mit Chromium und Node.js ≥22:

```sh
python -m http.server 8766 --bind 127.0.0.1
# In einem zweiten Terminal (CHROME ggf. auf den Chromium-Pfad setzen):
node tests/playability.mjs
```
