# Game

Web igra za iPhone (PWA). Otvori adresu u Safariju, dodirni **Dijeli → Dodaj na početni zaslon**.

Trenutno je ovdje probna igra *Svjetlonoša* za provjeru objave i ažuriranja.

## Pravila za ažuriranja (da se napredak nikad ne izgubi)
- Adresa igre se nikad ne mijenja (napredak je vezan uz nju).
- Ključ spremanja u `save.js` se nikad ne mijenja; promjena oblika podataka = novi `SCHEMA_VERSION` + migracija.
- Svako izdanje: povećaj `GAME_VERSION` u `game.js` i `CACHE` u `sw.js`.
