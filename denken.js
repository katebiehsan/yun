/* Denk-Anzeige „Vier Tropfen“: vier Striche fallen versetzt wie im Regenzeichen 雨. Reines CSS (app.css, „Vier Tropfen“) nur mit
   transform und opacity: das zeichnet der Grafikteil allein, auch wenn die Antwort gerade viel rechnet. Vorher lief hier
   ein 3D-Knoten auf einer Zeichenfläche: er belegte beim Nachdenken 6,6 % des Hauptfadens, die Tropfen 0,2 % (gemessen 30.12.2026). */
export const denkt = () => '<span class="denk" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
