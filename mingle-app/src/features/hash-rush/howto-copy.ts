// How to play, in the app languages the game itself does not speak
// (engine/client/i18n.js has Korean, English, Japanese and Chinese only).
// The same rules in the same order as the game's own `how` lines, so the shots
// land after the same lines: 14 lines, then a caption for each shot.
// Words follow copy.ts (the bonk, the round, the lobby). `<b>` is the only markup.

import type { HashRushCopyLocale } from './copy'

export type HashRushHowToCopy = {
  tagline: string
  how: string[]
  shots: { start: string; seed: string; maps: string }
}

export type HashRushHowToCopyLocale = Exclude<HashRushCopyLocale, 'ko' | 'en' | 'ja' | 'zh-CN' | 'zh-TW'>

export const HASH_RUSH_HOWTO_COPY: Record<HashRushHowToCopyLocale, HashRushHowToCopy> = {
  fr: {
    tagline: 'Attrapez une graine de tournesol et soyez le <b>premier rentré au terrier</b> pour gagner ! Une pichenette renvoie n’importe qui chez lui les mains vides.',
    how: [
      '<b>Bouger</b> WASD · flèches du clavier · flèches à l’écran · glissez sur la carte pour continuer dans ce sens, touchez pour arrêter',
      '<b>Pichenette</b> Espace · bouton Pichenette',
      '<b>Restez immobile 2 secondes</b> à côté du tournesol pour prendre une graine. Un seul hamster à la fois ! Bouger ou donner une pichenette remet le compte à zéro.',
      'Rapportez la graine dans le terrier pour gagner.',
      'Un <b>🌀 portail</b> près du tournesol vous ramène seulement chez vous : ce n’est pas le terrier, et il ne marche pas avec une graine. Servez-vous-en pour couper la route à celui qui est devant !',
      'Les couloirs ont la largeur d’un hamster : <b>personne ne peut doubler</b>. Si le passage est bloqué, battez-vous ou prenez un autre chemin.',
      'Une pichenette ne touche que si vous êtes <b>juste à côté</b> de la cible. Si vous ratez, vous restez figé un instant : faites rater l’autre d’abord !',
      'Dans le terrier, personne ne peut donner ni recevoir de pichenette.',
      'Après 40 secondes, c’est la <b>prolongation</b> : le terrier s’étend vers le tournesol, les graines se prennent de plus en plus vite (jusqu’à une seconde), et un hamster touché reste <b>sonné</b> 1,5 seconde dans son nid. À partir de 1:10, le terrier file jusqu’au tournesol : une graine prise là fait gagner tout de suite !',
      'En <b>jeu par équipes</b>, les coéquipiers ne peuvent pas se donner de pichenette et peuvent se traverser. Une graine rapportée par un coéquipier fait gagner toute l’équipe. Des équipes inégales, comme 3 contre 2, sont possibles. Mais si des coéquipiers sont <b>l’un sur l’autre</b> et que l’un est touché, tous ceux qui se chevauchent tombent avec lui !',
      'Si personne ne rapporte de graine avant <b>1:45</b>, le hamster qui a donné <b>le plus de pichenettes</b> gagne la manche. À égalité : celui qui en a reçu le moins, puis celui qui a pris le plus de graines ; encore à égalité, la victoire est partagée !',
      'Avec une graine, <b>maintenez F (ou K) puis relâchez</b> pour la lancer devant vous · maintenez puis relâchez le bouton Lancer. Tous les rivaux à moins de quatre hamsters tombent, mais la graine est perdue !',
      'Le premier hamster à <b>10 victoires</b> est le <b>🏆 champion</b> ! Les victoires se comptent par hamster, pas par équipe, et ceux qui y arrivent ensemble partagent le titre. Ensuite tout le monde retourne au salon et les scores repartent de zéro ; les anciens résultats restent au salon tant que la salle existe.',
      'Chaque carte a ses couloirs et ses pièges : trous de taupe dans le <b>désert</b>, canons à graines dans l’<b>usine</b>, vagues sur la <b>plage</b> (mouillé, on est lent), sol glissant sur la <b>glace</b>, grilles coulissantes au <b>cimetière</b>. Chacun prévient avant !',
    ],
    shots: {
      start: 'Le tournesol est en haut et le terrier en bas ; les portails 🌀 vous ramènent chez vous. Bougez avec les flèches en bas à gauche, donnez une pichenette avec le bouton en bas à droite.',
      seed: 'Restez immobile près du tournesol pour prendre une graine, puis rapportez-la au terrier pour gagner.',
      maps: 'La plage : les vagues vous ralentissent quand vous êtes mouillé. Chaque carte a ses chemins et ses pièges.',
    },
  },
  de: {
    tagline: 'Schnapp dir einen Sonnenblumenkern und sei <b>als Erster zu Hause</b>, dann gewinnst du! Eine Kopfnuss schickt jeden mit leeren Pfoten heim.',
    how: [
      '<b>Bewegen</b> WASD · Pfeiltasten · Pfeile auf dem Bildschirm · über die Karte wischen, um in diese Richtung weiterzulaufen, tippen zum Anhalten',
      '<b>Kopfnuss</b> Leertaste · Kopfnuss-Taste',
      '<b>Bleib 2 Sekunden still</b> neben der Sonnenblume stehen, um einen Kern zu nehmen. Immer nur ein Hamster! Wer sich bewegt oder eine Kopfnuss gibt, fängt von vorn an.',
      'Bring den Kern in den Bau, dann hast du gewonnen.',
      'Ein <b>🌀 Portal</b> bei der Sonnenblume bringt dich nur nach Hause zurück: Es ist nicht der Bau, und mit einem Kern geht es nicht. Schneide damit dem den Weg ab, der vorn liegt!',
      'Die Gänge sind einen Hamster breit, also <b>kommt niemand vorbei</b>. Ist der Weg versperrt, kämpfe oder nimm einen anderen.',
      'Eine Kopfnuss trifft nur, wenn du <b>direkt neben</b> dem Ziel stehst. Wer danebenhaut, erstarrt kurz. Lass also erst die anderen danebenhauen!',
      'Im Bau kann niemand eine Kopfnuss geben oder bekommen.',
      'Nach 40 Sekunden beginnt die <b>Verlängerung</b>: Der Bau wächst zur Sonnenblume hin, Kerne lösen sich immer schneller (bis auf eine Sekunde), und wer getroffen wird, ist in seinem Nest 1,5 Sekunden <b>benommen</b>. Ab 1:10 schießt der Bau bis zur Sonnenblume, und ein Kern, der dort genommen wird, gewinnt sofort!',
      'Im <b>Teamspiel</b> können sich Teamkollegen keine Kopfnuss geben und durcheinander hindurchlaufen. Bringt einer den Kern nach Hause, gewinnt das ganze Team. Ungleiche Teams wie 3 gegen 2 sind in Ordnung. Aber stehen Teamkollegen <b>ineinander</b> und einer wird getroffen, fallen alle um, die sich überlappen!',
      'Bringt bis <b>1:45</b> niemand einen Kern nach Hause, gewinnt der Hamster mit den <b>meisten Kopfnüssen</b> die Runde. Bei Gleichstand: wer am wenigsten abbekommen hat, dann wer die meisten Kerne genommen hat. Immer noch gleich? Dann teilen sie sich den Sieg!',
      'Mit einem Kern: <b>F (oder K) halten und loslassen</b>, um ihn in Blickrichtung zu werfen · Wurf-Taste halten und loslassen. Jeder Gegner im Umkreis von vier Hamstern fällt um, aber der Kern ist weg!',
      'Der erste Hamster mit <b>10 Siegen</b> ist <b>🏆 Champion</b>! Siege zählen pro Hamster, nicht pro Team; wer gleichzeitig ankommt, teilt sich den Titel. Danach gehen alle zurück in die Lobby und die Punkte beginnen neu. Frühere Ergebnisse bleiben in der Lobby, solange es den Raum gibt.',
      'Jede Karte hat eigene Gänge und eigene Tücken: Maulwurfslöcher in der <b>Wüste</b>, Kernkanonen in der <b>Fabrik</b>, Wellen am <b>Strand</b> (nass ist langsam), glatter Boden auf dem <b>Eis</b>, Schiebetore auf dem <b>Friedhof</b>. Alles kündigt sich vorher an!',
    ],
    shots: {
      start: 'Oben ist die Sonnenblume, unten der Bau; die 🌀 Portale bringen dich nach Hause. Bewege dich mit den Pfeilen unten links, die Kopfnuss-Taste ist unten rechts.',
      seed: 'Bleib bei der Sonnenblume still stehen, um einen Kern zu nehmen, und trag ihn nach Hause, um zu gewinnen.',
      maps: 'Der Strand: Wellen machen dich nass und langsam. Jede Karte hat eigene Wege und Fallen.',
    },
  },
  es: {
    tagline: '¡Toma una semilla de girasol y sé el <b>primero en llegar a casa</b> para ganar! Un coscorrón manda a cualquiera a casa con las manos vacías.',
    how: [
      '<b>Moverse</b> WASD · flechas del teclado · flechas en pantalla · desliza por el mapa para seguir en esa dirección, toca para parar',
      '<b>Coscorrón</b> Espacio · botón de coscorrón',
      '<b>Quédate quieto 2 segundos</b> junto al girasol para tomar una semilla. ¡Solo un hámster a la vez! Si te mueves o das un coscorrón, vuelves a empezar.',
      'Lleva la semilla a la madriguera para ganar.',
      'Un <b>🌀 portal</b> cerca del girasol solo te lleva de vuelta a casa: no es la madriguera y no funciona si llevas una semilla. ¡Úsalo para cortarle el paso al que va delante!',
      'Los pasillos tienen el ancho de un hámster, así que <b>nadie puede adelantar</b>. Si te cierran el paso, pelea o ve por otro camino.',
      'Un coscorrón solo acierta si estás <b>justo al lado</b> del otro. Si fallas, te quedas parado un momento: ¡haz que falle él primero!',
      'Dentro de la madriguera nadie puede dar ni recibir coscorrones.',
      'A los 40 segundos empieza la <b>prórroga</b>: la madriguera se extiende hacia el girasol, las semillas se toman cada vez más rápido (hasta en un segundo) y, si te dan un coscorrón, quedas <b>aturdido</b> 1,5 segundos en tu nido. Desde 1:10 la madriguera llega hasta el girasol, ¡y una semilla tomada allí gana al instante!',
      'En el <b>juego por equipos</b>, los compañeros no pueden darse coscorrones y pueden atravesarse. Si un compañero lleva una semilla a casa, gana todo el equipo. Los equipos desiguales, como 3 contra 2, valen. Pero si varios compañeros están <b>uno encima de otro</b> y le dan a uno, ¡caen todos los que se solapan!',
      'Si nadie lleva una semilla a casa antes de <b>1:45</b>, gana la ronda el hámster que dio <b>más coscorrones</b>. Si hay empate, el que recibió menos; después, el que tomó más semillas; si siguen empatados, ¡comparten la victoria!',
      'Con una semilla, <b>mantén F (o K) y suelta</b> para lanzarla hacia donde miras · mantén y suelta el botón Lanzar. Caen todos los rivales a menos de cuatro hámsteres, ¡pero te quedas sin semilla!',
      '¡El primer hámster con <b>10 victorias</b> es el <b>🏆 campeón</b>! Las victorias se cuentan por hámster, no por equipo, y los que llegan a la vez comparten el título. Después todos vuelven a la sala y el marcador empieza de cero; los resultados anteriores se quedan en la sala mientras exista.',
      'Cada mapa tiene sus pasillos y sus trampas: hoyos de topo en el <b>desierto</b>, cañones de semillas en la <b>fábrica</b>, olas en la <b>playa</b> (mojado vas lento), suelo resbaladizo en el <b>hielo</b> y puertas correderas en el <b>cementerio</b>. ¡Todos avisan antes!',
    ],
    shots: {
      start: 'El girasol está arriba y la casa abajo; los portales 🌀 te llevan a casa. Muévete con las flechas de abajo a la izquierda y da coscorrones con el botón de abajo a la derecha.',
      seed: 'Quédate quieto junto al girasol para tomar una semilla y llévala a casa para ganar.',
      maps: 'La playa: las olas te mojan y vas más lento. Cada mapa tiene sus caminos y sus trampas.',
    },
  },
  pt: {
    tagline: 'Pegue uma semente de girassol e seja o <b>primeiro a chegar em casa</b> para vencer! Um cascudo manda qualquer um para casa de mãos vazias.',
    how: [
      '<b>Mover</b> WASD · setas do teclado · setas na tela · deslize no mapa para seguir nessa direção, toque para parar',
      '<b>Cascudo</b> Espaço · botão de cascudo',
      '<b>Fique parado por 2 segundos</b> ao lado do girassol para pegar uma semente. Um hamster de cada vez! Se você se mexer ou der um cascudo, começa de novo.',
      'Leve a semente até a toca para vencer.',
      'Um <b>🌀 portal</b> perto do girassol só leva você de volta para casa: ele não é a toca e não funciona com uma semente. Use-o para cortar o caminho de quem está na frente!',
      'Os corredores têm a largura de um hamster, então <b>ninguém ultrapassa</b>. Se o caminho estiver fechado, brigue ou vá por outro lado.',
      'O cascudo só acerta se você estiver <b>bem ao lado</b> do alvo. Se errar, você fica travado por um instante: faça o outro errar primeiro!',
      'Dentro da toca ninguém dá nem leva cascudo.',
      'Depois de 40 segundos vem a <b>prorrogação</b>: a toca cresce em direção ao girassol, as sementes saem cada vez mais rápido (até um segundo) e quem leva um cascudo fica <b>tonto</b> no ninho por 1,5 segundo. A partir de 1:10 a toca avança até o girassol, e uma semente pega ali vence na hora!',
      'No <b>jogo em times</b>, colegas de time não dão cascudo uns nos outros e podem passar uns pelos outros. Se um colega leva a semente para casa, o time todo vence. Times desiguais, como 3 contra 2, valem. Mas se colegas estiverem <b>um em cima do outro</b> e um levar um cascudo, todos os que estão sobrepostos caem juntos!',
      'Se ninguém levar uma semente para casa até <b>1:45</b>, o hamster que deu <b>mais cascudos</b> vence a rodada. No empate, quem levou menos; depois, quem pegou mais sementes; se continuar empatado, eles dividem a vitória!',
      'Com uma semente, <b>segure F (ou K) e solte</b> para jogá-la para onde você está olhando · segure e solte o botão Lançar. Todo rival a até quatro hamsters de distância cai, mas a semente se perde!',
      'O primeiro hamster com <b>10 vitórias</b> é o <b>🏆 campeão</b>! As vitórias contam por hamster, não por time, e quem chega junto divide o título. Depois todos voltam para o saguão e o placar recomeça; os resultados antigos ficam no saguão enquanto a sala existir.',
      'Cada mapa tem seus corredores e suas armadilhas: buracos de toupeira no <b>deserto</b>, canhões de sementes na <b>fábrica</b>, ondas na <b>praia</b> (molhado fica lento), chão escorregadio no <b>gelo</b> e portões deslizantes no <b>cemitério</b>. Todos avisam antes!',
    ],
    shots: {
      start: 'O girassol fica em cima e a casa embaixo; os portais 🌀 levam você para casa. Mova-se com as setas embaixo à esquerda e dê cascudos com o botão embaixo à direita.',
      seed: 'Fique parado ao lado do girassol para pegar uma semente e leve-a para casa para vencer.',
      maps: 'A praia: as ondas molham você e você fica lento. Cada mapa tem seus caminhos e suas armadilhas.',
    },
  },
  it: {
    tagline: 'Prendi un seme di girasole e torna <b>a casa per primo</b> per vincere! Uno scappellotto rimanda chiunque a casa a mani vuote.',
    how: [
      '<b>Muoversi</b> WASD · frecce della tastiera · frecce sullo schermo · scorri sulla mappa per continuare in quella direzione, tocca per fermarti',
      '<b>Scappellotto</b> Spazio · tasto scappellotto',
      '<b>Resta fermo 2 secondi</b> accanto al girasole per prendere un seme. Un criceto alla volta! Se ti muovi o dai uno scappellotto, ricominci da capo.',
      'Porta il seme nella tana per vincere.',
      'Un <b>🌀 portale</b> vicino al girasole ti riporta soltanto a casa: non è la tana e non funziona se hai un seme. Usalo per tagliare la strada a chi è davanti!',
      'Le corsie sono larghe un criceto, quindi <b>nessuno può sorpassare</b>. Se la strada è bloccata, combatti o prendi un’altra via.',
      'Lo scappellotto va a segno solo se sei <b>proprio accanto</b> al bersaglio. Se sbagli resti bloccato un attimo: fai sbagliare prima l’altro!',
      'Dentro la tana nessuno può dare o prendere scappellotti.',
      'Dopo 40 secondi iniziano i <b>supplementari</b>: la tana si allarga verso il girasole, i semi si prendono sempre più in fretta (fino a un secondo) e chi viene colpito resta <b>stordito</b> nel suo nido per 1,5 secondi. Da 1:10 la tana arriva fino al girasole, e un seme preso lì fa vincere subito!',
      'Nel <b>gioco a squadre</b> i compagni non possono darsi scappellotti e possono attraversarsi. Se un compagno porta un seme a casa, vince tutta la squadra. Vanno bene anche squadre impari, come 3 contro 2. Ma se dei compagni sono <b>uno sopra l’altro</b> e uno viene colpito, cadono tutti quelli sovrapposti!',
      'Se nessuno porta un seme a casa entro <b>1:45</b>, vince il round il criceto che ha dato <b>più scappellotti</b>. In caso di parità, chi ne ha presi meno; poi chi ha preso più semi; se è ancora pari, la vittoria è condivisa!',
      'Con un seme, <b>tieni premuto F (o K) e rilascia</b> per lanciarlo nella direzione in cui guardi · tieni premuto e rilascia il tasto Lancia. Tutti i rivali entro quattro criceti cadono, ma il seme è perso!',
      'Il primo criceto con <b>10 vittorie</b> è il <b>🏆 campione</b>! Le vittorie si contano per criceto, non per squadra, e chi ci arriva insieme condivide il titolo. Poi tutti tornano nella lobby e i punteggi ripartono da zero; i vecchi risultati restano nella lobby finché esiste la stanza.',
      'Ogni mappa ha le sue corsie e i suoi guai: buche delle talpe nel <b>deserto</b>, cannoni di semi nella <b>fabbrica</b>, onde sulla <b>spiaggia</b> (da bagnato vai piano), pavimento scivoloso sul <b>ghiaccio</b> e cancelli scorrevoli nel <b>cimitero</b>. Ognuno avvisa prima!',
    ],
    shots: {
      start: 'Il girasole è in alto e la casa in basso; i portali 🌀 ti riportano a casa. Muoviti con le frecce in basso a sinistra e dai lo scappellotto con il tasto in basso a destra.',
      seed: 'Resta fermo accanto al girasole per prendere un seme, poi portalo a casa per vincere.',
      maps: 'La spiaggia: le onde ti bagnano e vai più piano. Ogni mappa ha i suoi percorsi e le sue trappole.',
    },
  },
  ru: {
    tagline: 'Возьмите семечку подсолнуха и <b>первым вернитесь домой</b>, чтобы победить! Один щелбан отправляет любого домой с пустыми лапами.',
    how: [
      '<b>Движение</b> WASD · стрелки на клавиатуре · стрелки на экране · проведите по карте, чтобы идти в эту сторону, коснитесь, чтобы остановиться',
      '<b>Щелбан</b> Пробел · кнопка щелбана',
      '<b>Постойте 2 секунды на месте</b> рядом с подсолнухом, чтобы взять семечку. Только один хомяк за раз! Если двинуться или дать щелбан, отсчёт начнётся заново.',
      'Донесите семечку до норы, и вы победили.',
      '<b>🌀 Портал</b> рядом с подсолнухом только возвращает домой: это не нора, и с семечкой он не работает. С его помощью можно перехватить того, кто впереди!',
      'Дорожки шириной в одного хомяка, поэтому <b>обогнать нельзя</b>. Если путь закрыт, деритесь или идите другой дорогой.',
      'Щелбан попадает, только если вы стоите <b>вплотную</b> к сопернику. После промаха вы на мгновение замираете, так что пусть сначала промахнётся соперник!',
      'В норе никто не может ни дать, ни получить щелбан.',
      'Через 40 секунд начинается <b>овертайм</b>: нора растёт в сторону подсолнуха, семечки берутся всё быстрее (до одной секунды), а после щелбана хомяк 1,5 секунды сидит <b>оглушённый</b> в своём гнезде. С 1:10 нора доходит до самого подсолнуха, и взятая там семечка сразу приносит победу!',
      'В <b>командной игре</b> свои не могут дать друг другу щелбан и проходят друг сквозь друга. Если один из команды донёс семечку домой, побеждает вся команда. Неравные команды, например 3 на 2, тоже подходят. Но если свои <b>стоят друг в друге</b> и один получил щелбан, падают все, кто стоял с ним в одной точке!',
      'Если до <b>1:45</b> никто не донёс семечку домой, раунд выигрывает хомяк, который дал <b>больше всего щелбанов</b>. При равенстве побеждает тот, кто получил меньше; затем тот, кто взял больше семечек; если снова поровну, победа делится!',
      'С семечкой <b>зажмите F (или K) и отпустите</b>, чтобы бросить её туда, куда смотрите · зажмите и отпустите кнопку броска. Все соперники в пределах четырёх хомяков падают, но семечка пропадает!',
      'Первый хомяк с <b>10 победами</b> становится <b>🏆 чемпионом</b>! Победы считаются по хомякам, а не по командам, и те, кто пришёл к ним одновременно, делят титул. Затем все возвращаются в лобби, и счёт начинается заново; прошлые результаты остаются в лобби, пока существует комната.',
      'У каждой карты свои дорожки и свои ловушки: кротовые ямы в <b>пустыне</b>, пушки с семечками на <b>фабрике</b>, волны на <b>пляже</b> (мокрый идёт медленно), скользкий пол на <b>льду</b>, раздвижные ворота на <b>кладбище</b>. Каждая сначала предупреждает!',
    ],
    shots: {
      start: 'Подсолнух вверху, дом внизу; порталы 🌀 возвращают домой. Двигайтесь стрелками слева внизу, щелбан даётся кнопкой справа внизу.',
      seed: 'Постойте на месте у подсолнуха, чтобы взять семечку, и отнесите её домой, чтобы победить.',
      maps: 'Пляж: волны мочат хомяка, и он идёт медленнее. У каждой карты свои пути и ловушки.',
    },
  },
  ar: {
    tagline: 'خذ بذرة عبّاد الشمس وكن <b>أول من يعود إلى البيت</b> لتفوز! نقرة واحدة تعيد أي لاعب إلى بيته خالي اليدين.',
    how: [
      '<b>التحرك</b> WASD · مفاتيح الأسهم · الأسهم على الشاشة · اسحب على الخريطة لتواصل السير في ذلك الاتجاه، والمس الشاشة لتتوقف',
      '<b>النقرة</b> مفتاح المسافة · زر النقرة',
      '<b>قف ثابتًا لثانيتين</b> بجانب عبّاد الشمس لتأخذ بذرة. هامستر واحد فقط في كل مرة! إذا تحركت أو نقرت أحدًا يبدأ العدّ من جديد.',
      'احمل البذرة إلى الجحر لتفوز.',
      '<b>🌀 البوابة</b> قرب عبّاد الشمس تعيدك إلى بيتك فقط: هي ليست الجحر، ولا تعمل وأنت تحمل بذرة. استعملها لتقطع الطريق على من يسبقك!',
      'الممرات بعرض هامستر واحد، لذلك <b>لا أحد يستطيع التجاوز</b>. إذا سُدّ الطريق فقاتل أو اسلك طريقًا آخر.',
      'النقرة تصيب فقط إذا كنت <b>بجانب الهدف تمامًا</b>. إذا أخطأت تتجمّد للحظة، فاجعل خصمك يخطئ أولًا!',
      'داخل الجحر لا أحد يَنقر ولا يُنقر.',
      'بعد 40 ثانية يبدأ <b>الوقت الإضافي</b>: يتمدّد الجحر نحو عبّاد الشمس، وتؤخذ البذور أسرع فأسرع (حتى ثانية واحدة)، ومن يتلقّى نقرة يبقى <b>دائخًا</b> في عشّه 1.5 ثانية. من 1:10 يصل الجحر إلى عبّاد الشمس نفسه، والبذرة التي تؤخذ هناك تفوز فورًا!',
      'في <b>لعب الفرق</b> لا يستطيع أعضاء الفريق نقر بعضهم، ويمكنهم المرور عبر بعضهم. إذا أوصل أحدهم بذرة إلى البيت فاز الفريق كله. الفرق غير المتساوية مثل 3 ضد 2 مقبولة. لكن إذا كان أعضاء الفريق <b>واقفين داخل بعضهم</b> ونُقر أحدهم، سقط كل المتداخلين معه!',
      'إذا لم يوصل أحد بذرة إلى البيت حتى <b>1:45</b>، يفوز بالجولة الهامستر صاحب <b>أكثر النقرات</b>. عند التعادل يفوز من تلقّى نقرات أقل، ثم من أخذ بذورًا أكثر، وإذا استمر التعادل يتقاسمون الفوز!',
      'وأنت تحمل بذرة، <b>اضغط مطولًا على F (أو K) ثم اترك</b> لترميها في الاتجاه الذي تنظر إليه · اضغط مطولًا على زر الرمي ثم اتركه. يسقط كل خصم ضمن مسافة أربعة هامسترات، لكن البذرة تضيع!',
      'أول هامستر يصل إلى <b>10 انتصارات</b> هو <b>🏆 البطل</b>! تُحسب الانتصارات لكل هامستر لا لكل فريق، ومن يصلون معًا يتقاسمون اللقب. بعدها يعود الجميع إلى الردهة وتبدأ النتائج من جديد، وتبقى النتائج السابقة في الردهة ما دامت الغرفة موجودة.',
      'لكل خريطة ممراتها ومتاعبها: حفر الخلد في <b>الصحراء</b>، ومدافع البذور في <b>المصنع</b>، والأمواج على <b>الشاطئ</b> (المبتلّ بطيء)، وأرض زلقة على <b>الجليد</b>، وبوابات منزلقة في <b>المقبرة</b>. كلها تحذّرك أولًا!',
    ],
    shots: {
      start: 'عبّاد الشمس في الأعلى والبيت في الأسفل، وبوابات 🌀 تعيدك إلى البيت. تحرّك بالأسهم أسفل اليسار، وانقر خصمك بالزر أسفل اليمين.',
      seed: 'قف ثابتًا بجانب عبّاد الشمس لتأخذ بذرة، ثم احملها إلى البيت لتفوز.',
      maps: 'الشاطئ: الأمواج تبلّلك فتصير أبطأ. لكل خريطة طرقها وفخاخها.',
    },
  },
  hi: {
    tagline: 'सूरजमुखी का बीज उठाएं और जीतने के लिए <b>सबसे पहले घर पहुंचें</b>! एक टपली किसी को भी खाली हाथ घर भेज देती है।',
    how: [
      '<b>चलना</b> WASD · ऐरो कीज़ · स्क्रीन के तीर · उसी दिशा में चलते रहने के लिए मैप पर स्वाइप करें, रुकने के लिए टैप करें',
      '<b>टपली</b> स्पेस · टपली बटन',
      'बीज उठाने के लिए सूरजमुखी के पास <b>2 सेकंड बिना हिले खड़े रहें</b>। एक बार में एक ही हैम्स्टर! हिलने या टपली मारने पर गिनती फिर से शुरू होती है।',
      'बीज को बिल तक ले जाएं और जीत जाएं।',
      'सूरजमुखी के पास का <b>🌀 पोर्टल</b> आपको सिर्फ़ घर वापस भेजता है: वह खुद बिल नहीं है, और बीज साथ हो तो काम नहीं करता। जो आगे है उसका रास्ता काटने के लिए इसे इस्तेमाल करें!',
      'रास्ते एक हैम्स्टर जितने चौड़े हैं, इसलिए <b>कोई आगे नहीं निकल सकता</b>। रास्ता बंद हो तो लड़ें या दूसरा रास्ता लें।',
      'टपली तभी लगती है जब आप निशाने के <b>ठीक बगल में</b> हों। चूकने पर आप पल भर के लिए जम जाते हैं, इसलिए पहले सामने वाले को चूकने दें!',
      'बिल के अंदर कोई टपली न मार सकता है, न खा सकता है।',
      '40 सेकंड के बाद <b>ओवरटाइम</b> शुरू होता है: बिल सूरजमुखी की ओर फैलता है, बीज और जल्दी मिलने लगते हैं (एक सेकंड तक), और टपली खाने वाला अपने घोंसले में 1.5 सेकंड <b>चकराया</b> रहता है। 1:10 से बिल सूरजमुखी तक पहुंच जाता है, और वहां उठाया बीज तुरंत जिता देता है!',
      '<b>टीम खेल</b> में साथी एक-दूसरे को टपली नहीं मार सकते और एक-दूसरे के आर-पार चल सकते हैं। एक साथी बीज घर ले आए तो पूरी टीम जीतती है। 3 बनाम 2 जैसी असमान टीमें भी चलती हैं। लेकिन अगर साथी <b>एक-दूसरे के अंदर खड़े</b> हों और एक को टपली लगे, तो साथ खड़े सभी गिर जाते हैं!',
      'अगर <b>1:45</b> तक कोई बीज घर नहीं लाता, तो <b>सबसे ज़्यादा टपली</b> मारने वाला हैम्स्टर राउंड जीतता है। बराबरी हो तो जिसने सबसे कम टपली खाई; फिर जिसने सबसे ज़्यादा बीज उठाए; फिर भी बराबर हों तो जीत साझा होती है!',
      'बीज साथ हो तो उसे सामने की ओर फेंकने के लिए <b>F (या K) दबाकर रखें और छोड़ें</b> · फेंकने का बटन दबाकर रखें और छोड़ें। चार हैम्स्टर की दूरी तक का हर विरोधी गिर जाता है, लेकिन बीज चला जाता है!',
      'सबसे पहले <b>10 जीत</b> पाने वाला हैम्स्टर <b>🏆 चैंपियन</b> है! जीत हर हैम्स्टर की गिनी जाती है, टीम की नहीं, और साथ पहुंचने वाले खिताब बांटते हैं। फिर सब लॉबी में लौटते हैं और स्कोर नए सिरे से शुरू होता है; पुराने नतीजे रूम रहने तक लॉबी में रहते हैं।',
      'हर मैप के अपने रास्ते और अपनी मुसीबतें हैं: <b>रेगिस्तान</b> में छछूंदर के गड्ढे, <b>फ़ैक्टरी</b> में बीज की तोपें, <b>समुद्र तट</b> पर लहरें (भीगने पर धीमे), <b>बर्फ़</b> पर फिसलन भरा फ़र्श, <b>कब्रिस्तान</b> में खिसकते गेट। हर एक पहले चेतावनी देता है!',
    ],
    shots: {
      start: 'सूरजमुखी ऊपर है और घर नीचे; 🌀 पोर्टल आपको घर ले जाते हैं। नीचे बाईं ओर के तीरों से चलें, नीचे दाईं ओर के बटन से टपली मारें।',
      seed: 'बीज उठाने के लिए सूरजमुखी के पास बिना हिले खड़े रहें, फिर जीतने के लिए उसे घर ले जाएं।',
      maps: 'समुद्र तट: लहरों से भीगने पर आप धीमे हो जाते हैं। हर मैप के अपने रास्ते और जाल हैं।',
    },
  },
  th: {
    tagline: 'คว้าเมล็ดทานตะวันแล้ว<b>กลับถึงบ้านเป็นคนแรก</b>เพื่อชนะ! โดนเขกหัวทีเดียวก็ต้องกลับบ้านมือเปล่า',
    how: [
      '<b>เดิน</b> WASD · ปุ่มลูกศร · ลูกศรบนจอ · ปัดบนแผนที่เพื่อเดินต่อไปทางนั้น แตะเพื่อหยุด',
      '<b>เขกหัว</b> Space · ปุ่มเขกหัว',
      '<b>ยืนนิ่ง 2 วินาที</b>ข้างดอกทานตะวันเพื่อคว้าเมล็ด ได้ทีละตัวเท่านั้น! ถ้าขยับหรือเขกหัวต้องเริ่มนับใหม่',
      'พาเมล็ดกลับเข้าโพรงก็ชนะ',
      '<b>🌀 ประตูวาร์ป</b>ใกล้ดอกทานตะวันแค่พากลับบ้านเท่านั้น ไม่ใช่โพรง และใช้ไม่ได้ตอนถือเมล็ด ใช้ดักหน้าคนที่นำอยู่ได้!',
      'ทางเดินกว้างเท่าแฮมสเตอร์ตัวเดียว จึง<b>แซงกันไม่ได้</b> ถ้าโดนขวางก็สู้หรือไปทางอื่น',
      'เขกหัวโดนก็ต่อเมื่ออยู่<b>ติดกับ</b>เป้าหมาย ถ้าพลาดจะขยับไม่ได้ครู่หนึ่ง ทำให้อีกฝ่ายพลาดก่อนสิ!',
      'ในโพรงไม่มีใครเขกหัวหรือโดนเขกหัวได้',
      'ผ่านไป 40 วินาทีจะเข้า<b>ช่วงต่อเวลา</b>: โพรงขยายไปทางดอกทานตะวัน คว้าเมล็ดได้เร็วขึ้นเรื่อยๆ (เร็วสุด 1 วินาที) และคนที่โดนเขกหัวจะ<b>มึน</b>อยู่ที่รัง 1.5 วินาที ตั้งแต่ 1:10 โพรงจะขยายไปถึงดอกทานตะวัน คว้าเมล็ดตรงนั้นได้ก็ชนะทันที!',
      'ใน<b>โหมดทีม</b> เพื่อนร่วมทีมเขกหัวกันไม่ได้และเดินทะลุกันได้ เพื่อนร่วมทีมคนเดียวพาเมล็ดกลับบ้านได้ ทั้งทีมก็ชนะ ทีมจำนวนไม่เท่ากันอย่าง 3 ต่อ 2 ก็เล่นได้ แต่ถ้าเพื่อนร่วมทีม<b>ยืนซ้อนกัน</b>แล้วคนหนึ่งโดนเขกหัว ทุกคนที่ซ้อนกันจะล้มไปด้วย!',
      'ถ้าถึง <b>1:45</b> ยังไม่มีใครพาเมล็ดกลับบ้าน แฮมสเตอร์ที่<b>เขกหัวได้มากที่สุด</b>ชนะรอบนั้น ถ้าเท่ากัน คนที่โดนเขกน้อยที่สุดชนะ ถัดมาคือคนที่คว้าเมล็ดได้มากที่สุด ถ้ายังเท่ากันอีกก็ชนะร่วมกัน!',
      'ตอนถือเมล็ด <b>กด F (หรือ K) ค้างแล้วปล่อย</b>เพื่อขว้างไปทางที่หันหน้าอยู่ · กดปุ่มขว้างค้างแล้วปล่อย คู่แข่งทุกตัวในระยะสี่ตัวแฮมสเตอร์จะล้ม แต่เมล็ดจะหายไป!',
      'แฮมสเตอร์ตัวแรกที่<b>ชนะ 10 ครั้ง</b>คือ<b>🏆 แชมป์</b>! นับชัยชนะเป็นรายตัว ไม่ใช่รายทีม และถ้าถึงพร้อมกันก็ครองแชมป์ร่วมกัน จากนั้นทุกคนกลับล็อบบี้และเริ่มนับคะแนนใหม่ ผลที่ผ่านมาจะอยู่ในล็อบบี้จนกว่าห้องจะหายไป',
      'แต่ละแผนที่มีทางเดินและอุปสรรคของตัวเอง: หลุมตัวตุ่นใน<b>ทะเลทราย</b> ปืนใหญ่ยิงเมล็ดใน<b>โรงงาน</b> คลื่นที่<b>ชายหาด</b> (เปียกแล้วช้า) พื้นลื่นบน<b>น้ำแข็ง</b> ประตูเลื่อนใน<b>สุสาน</b> ทุกอย่างมีสัญญาณเตือนก่อน!',
    ],
    shots: {
      start: 'ดอกทานตะวันอยู่ด้านบน บ้านอยู่ด้านล่าง ประตูวาร์ป 🌀 พากลับบ้าน เดินด้วยปุ่มลูกศรมุมซ้ายล่าง เขกหัวด้วยปุ่มมุมขวาล่าง',
      seed: 'ยืนนิ่งข้างดอกทานตะวันเพื่อคว้าเมล็ด แล้วพากลับบ้านก็ชนะ',
      maps: 'ชายหาด: โดนคลื่นจนเปียกจะเดินช้าลง แต่ละแผนที่มีเส้นทางและกับดักต่างกัน',
    },
  },
  vi: {
    tagline: 'Lấy một hạt hướng dương và <b>về nhà đầu tiên</b> để thắng! Một cú cốc đầu là ai cũng phải về nhà tay trắng.',
    how: [
      '<b>Di chuyển</b> WASD · phím mũi tên · mũi tên trên màn hình · vuốt trên bản đồ để đi tiếp theo hướng đó, chạm để dừng',
      '<b>Cốc đầu</b> phím Cách · nút Cốc đầu',
      '<b>Đứng yên 2 giây</b> cạnh hoa hướng dương để lấy hạt. Mỗi lần chỉ một chuột hamster! Di chuyển hoặc cốc đầu là phải đếm lại từ đầu.',
      'Mang hạt về hang là thắng.',
      '<b>Cổng 🌀</b> gần hoa hướng dương chỉ đưa bạn về nhà: nó không phải là hang, và không dùng được khi đang mang hạt. Hãy dùng nó để chặn đầu người đang dẫn trước!',
      'Lối đi chỉ rộng bằng một chuột hamster nên <b>không ai vượt được ai</b>. Nếu bị chặn, hãy đánh hoặc đi đường khác.',
      'Cốc đầu chỉ trúng khi bạn đứng <b>ngay sát</b> mục tiêu. Đánh trượt thì bạn bị đứng hình một lúc, nên hãy để đối thủ đánh trượt trước!',
      'Trong hang, không ai cốc đầu hay bị cốc đầu được.',
      'Sau 40 giây là <b>hiệp phụ</b>: hang lan dần về phía hoa hướng dương, lấy hạt ngày càng nhanh (nhanh nhất là 1 giây), và ai bị cốc đầu sẽ <b>choáng</b> ở tổ 1,5 giây. Từ 1:10, hang lan tới tận hoa hướng dương, và lấy được hạt ở đó là thắng ngay!',
      'Khi <b>chơi theo đội</b>, đồng đội không cốc đầu nhau được và có thể đi xuyên qua nhau. Một đồng đội mang hạt về nhà là cả đội thắng. Đội lệch như 3 đấu 2 vẫn chơi được. Nhưng nếu các đồng đội <b>đứng chồng lên nhau</b> và một người bị cốc đầu thì tất cả cùng ngã!',
      'Nếu đến <b>1:45</b> chưa ai mang hạt về nhà, chuột hamster <b>cốc đầu nhiều nhất</b> thắng ván đó. Nếu bằng nhau thì người bị cốc ít nhất thắng; rồi đến người lấy nhiều hạt nhất; vẫn bằng nhau thì cùng thắng!',
      'Khi có hạt, <b>giữ F (hoặc K) rồi thả</b> để ném hạt về phía bạn đang nhìn · giữ rồi thả nút Ném. Mọi đối thủ trong khoảng bốn chuột hamster đều ngã, nhưng hạt sẽ mất!',
      'Chuột hamster đầu tiên đạt <b>10 lần thắng</b> là <b>🏆 nhà vô địch</b>! Lần thắng tính theo từng chuột hamster, không theo đội, và nếu về đích cùng lúc thì cùng nhận danh hiệu. Sau đó mọi người về sảnh và điểm tính lại từ đầu; kết quả cũ vẫn ở sảnh cho đến khi phòng đóng.',
      'Mỗi bản đồ có lối đi và rắc rối riêng: hố chuột chũi ở <b>sa mạc</b>, pháo bắn hạt ở <b>nhà máy</b>, sóng ở <b>bãi biển</b> (ướt thì chậm), sàn trơn ở <b>băng</b>, cổng trượt ở <b>nghĩa địa</b>. Tất cả đều báo trước!',
    ],
    shots: {
      start: 'Hoa hướng dương ở trên, nhà ở dưới; các cổng 🌀 đưa bạn về nhà. Di chuyển bằng các mũi tên ở góc dưới bên trái, cốc đầu bằng nút ở góc dưới bên phải.',
      seed: 'Đứng yên cạnh hoa hướng dương để lấy hạt, rồi mang về nhà để thắng.',
      maps: 'Bãi biển: bị sóng làm ướt thì đi chậm lại. Mỗi bản đồ có đường đi và bẫy riêng.',
    },
  },
}

/** The how-to in an app language the game does not speak; null where the game's own lines are used. */
export function hashRushHowToCopy(copyLocale: HashRushCopyLocale): HashRushHowToCopy | null {
  return (HASH_RUSH_HOWTO_COPY as Partial<Record<HashRushCopyLocale, HashRushHowToCopy>>)[copyLocale] ?? null
}
