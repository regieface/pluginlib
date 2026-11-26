> **Consolidation du 26/11/2026.** Le développement de L-Prep est en pause. LPC est désormais développé en priorité dans le dépôt indépendant `regieface/lpc`. Les décisions L-Prep et les fonctions encore à terminer restent la référence pour une reprise explicite.

<!-- L-PREP-LOT-EMPILEMENT-01 -->
### Empilement natif inter-session — progression incrémentale sécurisée (22/11/2026)

- Conforme à la priorité validée : permettre l’insertion de plugins de la bibliothèque dans des chaînes de sessions `.rack2`, sans modification des paramètres audio internes, et préserver tous les états opaques, les snapshots et le routage. L’export reste une **copie distincte** et doit être confirmé.
- Un couple **avant/après LiveProfessor réel** est obligatoire avant toute greffe d’un nouveau plugin. La licence, l’installation et la compatibilité d’un autre format ne peuvent pas être déduites de sa seule identité.
- Pour ce lot, seuls les empilements issus des références connues **F6-RTA (m) AU → F6-RTA (m) AU + [F6-RTA (m) AU ou RCompressor (m) AU]**, sur chaîne mono compatible, sont autorisés. Ni insertion universelle, ni chaînes multi-plugin arbitraires, ni VST3, ni édition des chunks AU.
- Consolider les vérifications de non-régression et ne réclamer des recettes LP manuelles qu’aux jalons représentatifs, pas pour chaque variante mineure.

---

<!-- L-PREP-LOT-GREFFE-ROUTAGE-01 -->
### Priorité de réalisation approuvée — développement par lots groupés (22/11/2026)

- L’utilisateur a demandé d’arrêter les validations LiveProfessor en chaîne sur de minuscules variations du même F6 et a accepté un chantier **regroupé** d’insertion inter-session, sans renoncer aux preuves binaires.
- Objectif maintenu : sélection directe dans la bibliothèque personnelle, conservation stricte des chaînes, plugin states, patches, snapshots et licences, puis export d’une **copie** `.rack2` distincte. La simple reconnaissance d’une variante installée ne vaut pas autorisation d’écriture native.
- La prise en charge de tous les plugins et formats n’est **pas** déclarée acquise. Le moteur commun ne doit autoriser que les couples avant/après exacts déjà validés dans LiveProfessor et les structures contrôlées ; les nouveaux traitements exigent des preuves avant autorisation.
- La validation LiveProfessor est regroupée aux **jalons fonctionnels majeurs**, en donnant priorité aux essais sur de véritables sessions de travail indépendantes et aux tests automatiques pour les régressions.

---

# L-Prep — Vision fonctionnelle et décisions de conception

> **Vision v1.2 — validée explicitement le 21 novembre 2026 et intégrée au dépôt local.**
> **Référence fonctionnelle en vigueur :** cette version v1.2, qui remplace les décisions contradictoires des versions antérieures. Les preuves de développement restent consignées séparément dans `L-PREP-STATE.md`.
> **Dépôt :** `regieface/pluginlib` — **Périmètre :** L-Prep et sa bibliothèque personnelle PluginLib
> **État du développement :** voir [`L-PREP-STATE.md`](L-PREP-STATE.md). Une décision validée ici ne prouve ni son implémentation ni ses tests.

## 0. Règle de lecture et préséance

- **Validée** : décision fonctionnelle explicitement confirmée (20–21/11/2026 ou antérieure compatible). **Pas nécessairement développée ni testée.**
- **À concevoir** : modalités, interface ou faisabilité à préciser ; aucune solution technique imposée.
- **Reportée** : intention conservée après la V1, sans date ni garantie.
- **Historique compatible** : précision textuellement confirmée dans le PDF du 17–20/11/2026, conservée sans réactiver une orientation ensuite abandonnée.
- **Proposition de détail** : hypothèse d’implémentation ou présentation pratique encore à confirmer ; ne pas la coder comme une décision.
- **Abandonnée/remplacée** : décision qui ne doit plus guider le développement ; son historique est conservé ci-dessous.
- **Développée/testée** : états **réservés à `L-PREP-STATE.md`**, avec référence de code et preuve de validation.

En cas de contradiction, les **décisions datées les plus récentes de ce document** prévalent sur les orientations anciennes de [`../PRODUCT_VISION.md`](../PRODUCT_VISION.md). Pour les faits techniques, la branche et le code vérifiés prévalent sur les descriptions. Ne pas réécrire le code au prétexte de mettre à jour cette vision.

### 0.1 Consolidation Vision & Conception — décisions validées prioritaires du 26/11/2026

Les décisions ci-dessous complètent la Vision v1.2 et **remplacent explicitement toute orientation antérieure contradictoire**. Leur inscription constitue une décision produit, pas une preuve de développement ; seul STATE décrit ce qui est effectivement réalisé et vérifié.

- **Priorité à la reprise de L-Prep :** livrer d’abord un parcours L-Prep V1 complet, fiable et réellement utilisable de bout en bout. Les perfectionnements secondaires et fonctions post-V1 ne doivent pas retarder ce parcours.
- **Création :** conserver la fenêtre unique validée en conception pour créer une session ou ajouter des chaînes en lot. Elle utilise le tableau commun décrit en §3 et en annexe B. La création d’une session vide est admise. Les formats d’entrée et de sortie sont choisis explicitement et indépendamment.
- **Ouverture native :** « Ouvrir une session `.rack2` » mène directement au constructeur après les contrôles internes. L’ancien aperçu préalable et les éditeurs techniques ne font pas partie du parcours V1. Une incompatibilité réelle peut seule interrompre l’ouverture.
- **Présentation V1 :** le constructeur s’ouvre en orientation horizontale, panneaux Chaîne et Plugins fermés. Aucun laboratoire, espace Expert, gestion de donneurs, d’attestations ou d’UID n’est visible. Ces mécanismes peuvent rester internes aux moteurs et aux tests.
- **Insertion :** la bibliothèque personnelle conserve l’ajout direct validé, notamment par double-clic. Les contrôles AU restent internes ; un refus est formulé simplement sans exposer la qualification technique.
- **Patch :** l’AutoPatch reste conservateur et dépend de l’ordre visuel réel. **ClearPatch retire intégralement le Patch de la session**, en une opération atomique, après confirmation explicite ; un refus, une annulation ou une incompatibilité ne produit aucune suppression partielle. Une chaîne ou une session volontairement non patchée est un état valide et **ne déclenche aucun avertissement**.
- **Bibliothèque :** conserver une bibliothèque unique et les deux filtres cochés par défaut. Le scan local est déclenché **exclusivement à la demande de l’utilisateur** : aucun scan automatique au démarrage, en arrière-plan ou selon un calendrier. Ses ambiguïtés alimentent la file de vérification persistante et reprenable.
- **Presets et remplacement :** les presets de chaînes restent réutilisables. Remplacer un plugin dans un preset ou une chaîne exige une destination et une variante compatibles, une revue explicite et une application atomique ; ne jamais déduire une substitution, convertir un format, altérer silencieusement le routage ou perdre l’instance antérieure en cas de refus.
- **LPC V1 :** les huit poussoirs des encodeurs sont assignables dès la V1. Le fader est reporté après la V1. La création de profils est **manuelle assistée** : l’outil aide à relever et disposer les paramètres réellement exposés, mais ne fabrique ni identifiant, ni unité, ni mapping non vérifié.
- **Identité visuelle :** l’identité visuelle officielle déjà validée est la référence des interfaces et livrables L-Prep/LPC. Réutiliser ses éléments officiels ; ne pas introduire de logo, marque ou charte parallèle. Sa présence dans VISION ne prouve pas à elle seule son intégration complète dans chaque écran.

## 1. Produits, responsabilités et principes communs

### L-Prep — constructeur de sessions

**Validé.** Application de préparation **hors ligne** de sessions LiveProfessor (LP), avec **import et export manuels de fichiers `.rack2`**. L'utilisateur prépare, visualise et ajuste une structure dans un constructeur visuel : chaînes, plugins de sa collection, entrées/sorties, connexions audio, patch, AutoPatch et modèles réutilisables. Un même modèle cohérent doit alimenter les différentes vues, sans créer des représentations concurrentes.

- **Format utilisateur de référence : `.rack2`.** L’accueil met en avant l’ouverture d’une session native et le constructeur natif rend l’export sur copie directement accessible. Le JSON sert à la représentation interne et aux modèles structurels. Les projets JSON existants et leurs versions restent accessibles par un parcours de compatibilité explicite.
- Pas de connexion/synchronisation temps réel ni de synchronisation bidirectionnelle automatique avec LP.
- Pas de gestion d'un parc de machines, d'inventaires « par ordinateur » ni de conversion automatique AU ↔ VST3. **Les entrées et sorties sont définies par session** ; d'éventuelles structures techniques historiques « machine/environnement » sont à examiner avant migration.
- Pas d'édition des **paramètres audio internes des plugins** depuis L-Prep. Les plugins restent identifiables et leurs états encapsulés, mais non modifiés arbitrairement.
- Conserver **les originaux `.rack2`**, les états opaques AU/VST3, les snapshots, les données MIDI et toutes les sections inconnues. Toute édition est explicite, conservatrice, contrôlée et **exportée sous une copie distincte**. Les versions/fonctions non éprouvées sont refusées plutôt que réécrites par supposition.
- Possibilité de travailler dans LP après import ; pas de changement silencieux de la session LP ouverte.
- Conserver les outils existants du constructeur plutôt que créer des moteurs parallèles pour le natif et le modèle JSON. Les adaptations doivent être documentées et testées.
- **Ergonomie de référence validée le 21/11/2026 :** en cas de choix d’interface, d’interaction ou de raccourci, privilégier le comportement le plus proche possible de LiveProfessor pour faciliter la prise en main et la compréhension de L-Prep, tout en conservant les vues déjà validées. Le fonctionnement de **Maj** pour cumuler des sélections dans le Patch de LiveProfessor a été vérifié par l’utilisateur ; ne pas le déclarer indisponible sur la seule foi d’une liste de raccourcis documentée.

### LPC — L-Prep Controller (référence historique)

Le dépôt `regieface/lpc` porte la documentation et les décisions courantes de LPC. Les choix ci-dessous retracent la conception commune antérieure.

**Validé :** l'ancien nom **PLC** est remplacé par **LPC — L-Prep Controller**. LPC est une **application indépendante** de L-Prep, utilisable pendant le concert **sans lancer L-Prep** et sans imposer de connexion à sa bibliothèque.

- Prioritaires : contrôle de LiveProfessor et des plugins actifs, transport/feedback MIDI, profils de plugins et de surfaces de contrôle, ciblage sûr de l'instance et préservation du travail déjà réalisé (notamment les profils et expériences F6).
- **Cible active :** la GUI du plugin **ouverte, affichée et effectivement active** dans LiveProfessor. Sélectionner seulement un plugin dans la liste d'une chaîne ne suffit pas. Si plusieurs GUI sont ouvertes, **une seule instance active** reçoit les commandes ; jamais toutes les instances d'un même plugin. Les modifications doivent correspondre à la GUI regardée.
- **Changement automatique et immédiat de cible et de profil** lorsque la GUI active change, sans opération manuelle dans LPC ; s'il manque une preuve fiable de l'instance ou du profil, refuser le mapping plutôt que piloter la mauvaise cible.
- **Profils réutilisables par plugin**, indépendants d'une session LiveProfessor et partageables avec les outils de préparation sans dépendance d'exécution à L-Prep. Distinguer description des paramètres du plugin, profil de contrôle, mapping du contrôleur et liaison à l'instance cible. Plusieurs pages par plugin sont possibles.
- **Sécurité des mappings :** la création et toute reconfiguration sont volontaires, avec sauvegarde préalable et validation ; ne pas déduire un état confirmé d'un simple message envoyé. Préserver les protections AX/MIDI/OSC déjà développées et l'historique de validation F6, sans les déclarer achevées.
- **X-Touch Mini, ergonomie validée :** huit encodeurs pour les paramètres du plugin actif ; leurs **huit poussoirs sont assignables dès la V1** ; seize boutons inférieurs pour ses fonctions ; bouton **A = page précédente**, bouton **B = page suivante** (navigation entre pages utilisées, sans pages vides). Le **fader est reporté après la V1** et certains retours visuels restent à concevoir. Vérifier les messages réels en mode MC/Mackie Control, sans présumer des layers A/B ordinaires.
- **Pas de gestion générale des cues ni des ViewSets par LPC** ; ils restent hors de son périmètre. Ne pas réintroduire de bascule « Plugin/LiveProfessor » sur les boutons.
- Les informations de profil peuvent être préparées et réutilisées entre applications, **sans dépendance d'exécution** ; aucune transmission ou écriture structurelle silencieuse dans LP.
- L'éditeur graphique avancé de surfaces MIDI est **reportable** après la V1.
- LPC reste agnostique vis-à-vis du matériel ; l'actuel X-Touch Mini est une référence de test, non une restriction produit.

### PluginLib — bibliothèque locale de plugins installés et/ou licenciés

**Décision actualisée et validée le 21/11/2026.** Abandon du **catalogue général exhaustif**, y compris d'un catalogue caché permanent. Une **seule bibliothèque** réunit : (1) les plugins effectivement détectés sur l'ordinateur local ; (2) ceux pour lesquels l'utilisateur détient une licence utilisable, **même s'ils sont désinstallés** ; (3) les références et droits historiques nécessaires à la continuité (licences expirées, plugins temporairement absents, fiches anciennes), sans leur imposer un onglet « Archives » distinct. Ne pas ajouter de produits du marché sans lien avec ces ensembles simplement pour reconstruire un catalogue universel.

**Deux filtres seulement, indépendants, cochés par défaut :**

- `Licence active` : conserve les plugins disposant **d'au moins un droit d'utilisation actif vérifié** ; une licence non documentée ou une information manquante ne valent pas confirmation de licence active.
- `Installation présente` : conserve les plugins dont l'installation locale est constatée lors du scan pertinent.
- **Les deux cochés** = intersection : installés **et** licenciés ; **un seul coché** = ce critère seul ; **aucun coché** = tous les plugins conservés dans la bibliothèque, y compris les références historiquement archivées ou sans licence actuelle. Aucun autre filtre de statut permanent et aucune section « Installés » / « Mes licences » / « Archives » ne sont à recréer. La recherche technique par type/sous-type, validée historiquement, reste possible **sans ajouter de cases de filtre permanentes** à cette interface ; sa présentation éventuelle en recherche avancée reste à arbitrer.
- Une **licence active d'un plugin désinstallé** reste enregistrée et visible dès que `Installation présente` est décoché. L'absence d'un plugin au scan ne supprime jamais ses droits, ses profils ni sa fiche. Un plugin nouvellement installé et dont la licence n'est pas encore confirmée peut être masqué par les filtres par défaut ; le **résumé de scan et la file de vérification** doivent permettre de le retrouver sans ajouter un troisième filtre permanent (présentation exacte à concevoir).

#### Scan local manuel et création automatique des fiches — validé

1. Le **scan des installations fonctionne localement, sans Internet et uniquement sur déclenchement manuel explicite**. Il n’est lancé ni au démarrage, ni en arrière-plan, ni selon un calendrier. Il identifie les nouveaux plugins et distingue installation constatée, identité du produit et statut de licence. Les formats effectivement analysés (notamment AU/VST3), leurs identifiants et leur comportement en cas de scan incomplet sont **à vérifier techniquement** ; aucune conversion AU ↔ VST3. Cette décision remplace les anciennes orientations de scan automatique intégré.
2. À la découverte d'un **nouveau produit**, créer automatiquement une **fiche minimale persistante**, même si aucune source web n'est disponible. Distinguer les formats/variantes d'installation et ne fusionner des identités que lorsque la correspondance est sûre ; une identité ambiguë va en vérification manuelle, sans fusion forcée.
3. L’enrichissement documentaire éventuel reste distinct du scan local manuel et ne peut pas déclencher un nouveau scan. Son lancement et son calendrier doivent respecter les commandes explicites validées ; il ne bloque jamais l’ouverture d’une fiche ni le constructeur.
4. Lors d’un nouveau scan demandé par l’utilisateur, enrichir progressivement les observations locales et fiches déjà enregistrées, principalement leurs champs absents ou incertains, sans écraser les valeurs validées ni les observations personnelles. Un échec laisse une fiche utilisable, avec ses champs inconnus.
5. **Intégrer automatiquement uniquement les données clairement vérifiées**, avec leur provenance et, si nécessaire, version/contexte. Les correspondances ambiguës, conflits entre sources ou contradictions avec une donnée déjà validée sont **soumis à une décision humaine** ; aucune valeur devinée.

#### Contenu et provenance des fiches — validé / historiquement compatible

- Nom, fabricant réel, identifiants, édition/version et URL officielle ; **véritable visuel** lorsque disponible (absence explicitement signalée, pas d'interface inventée).
- **Type de traitement → famille/sous-type facultatif → caractéristiques pertinentes**, sans catégories générales `Analog Modeled Plugins` ni `Surround` ; ne pas confondre avec les neuf familles musicales de chaînes.
- Informations techniques sourcées lorsqu'elles existent : latences **48/96 kHz** (une absence ne signifie jamais zéro), formats, canaux, fonctions M/S, sidechain externe, mix, oversampling, paramètres d'attaque/release, technologie de compression, etc. Les mesures CPU ou latences personnelles conservent leurs **conditions de mesure**.
- Notes, étiquettes **personnelles libres**, observations et rapports d'incidents live : symptôme, logiciel/hôte, version, conditions, statut, historique. Une mise à jour fabricant ne lève pas automatiquement l'avertissement « À éviter en live » : attendre un **retest confirmé**. Les comparaisons et aides à la recherche compatibles avec la collection peuvent être **reportées**, sans rétablir un catalogue mondial.
- Distinguer **vérifié**, **à confirmer**, **inconnu**, **mesuré personnellement** et **appréciation subjective**. Une nouvelle source contradictoire doit être présentée, pas remplacer silencieusement l'ancienne vérité validée.

#### Vérification manuelle groupée, différable et reprenable — validé le 21/11/2026

- Toutes les ambiguïtés et contradictions d'un ou plusieurs scans alimentent **une file de vérification persistante unique**, et non une succession de fenêtres imposées ; examen de chaque cas selon les besoins.
- L'utilisateur peut **reporter l'ensemble**, traiter quelques éléments, **interrompre** et **reprendre à volonté**, y compris après fermeture/redémarrage. Chaque résolution enregistrée est conservée ; les éléments non traités demeurent en attente, de nouveaux scans peuvent en ajouter sans remettre le travail à zéro.
- **Aucun blocage** de l'utilisation hors ligne de L-Prep tant qu'une fiche demeure en attente. Tant qu'une ambiguïté n'est pas levée, éviter l'association hasardeuse à une mauvaise fiche ou licence.
- Suspendre la vérification manuelle conserve la file et n’efface aucune observation. Aucun scan automatique ne continue en arrière-plan ; une nouvelle collecte locale exige une action manuelle explicite.

#### Licences et cycle de vie — décisions conservées

**Filtre « Licence active » — décision validée le 25 novembre 2026.**

- Afficher une seule fiche par produit et conserver des provenances distinctes pour la collection historique et iLok V1. Le filtre accepte la déclaration historique selon sa logique actuelle, ou un droit iLok admissible. Un droit indépendant demeure utilisable quand l’autre source indique un état défavorable.
- Un droit iLok admissible a une association fiable, un statut déclaré `active` et des conditions de validité satisfaites. Une licence perpétuelle peut être admissible sans échéance. Une licence temporaire exige une échéance exploitable et non dépassée. Une date ou un fuseau ambigu conduit à « À vérifier ». Les statuts `expired`, `suspended` et `unknown` ne suffisent pas à eux seuls.
- Afficher les provenances et les désaccords. Une déclaration active dans l’export iLok laisse l’activation sur ce Mac non vérifiée. Éviter toute fusion ou addition intersources sans preuve d’identité commune.

**Identité et conservation iLok V1 — validées explicitement le 23 novembre 2026.**

- L’identité d’une licence associe le compte iLok source, l’éditeur, le produit et la référence de licence lorsqu’elle existe. Une fiche plugin peut porter plusieurs licences indépendantes.
- Un renouvellement conserve l’identité et l’historique lorsque la référence est vérifiée. Une nouvelle référence ou une référence absente n’entraîne aucune fusion automatique.
- Les transferts supposés et les disparitions ne déclenchent aucune suppression automatique. Toute correspondance ambiguë exige une décision manuelle explicite.

- **Parcours d’import iLok V1 (LIB-69)** : sélectionner le CSV, examiner un récapitulatif des ajouts, modifications, droits conservés et ambiguïtés, puis confirmer le lot. Le compte et les références viennent de l’export. Les rapprochements exacts et uniques sont proposés automatiquement ; les cas non résolus restent hors du lot et peuvent être examinés individuellement. Une sauvegarde de la révision précédente accompagne chaque écriture. Le fichier chiffré indépendant reste disponible dans le récapitulatif et sa vérification est exigée avant une première écriture dans un registre vide.
- **Import CSV iLok manuel** prioritaire pour renseigner les droits ; aperçu et validation groupée des ajouts/changements, cas ambigus examinés individuellement. Un plugin simplement installé n'est **jamais présumé licencié**. L'enrichissement documentaire automatique d'une fiche ne crée pas de droit d'utilisation.
- Pour chaque produit, conserver les **licences multiples indépendantes** (perpétuelle, abonnement, bundle, etc.) et leur historique. Dès qu'un droit utilisable existe, le statut `Licence active` reste vrai même si un autre droit a expiré.
- **Aucune expiration présumée** depuis un CSV absent/incomplet, un scan d'installation, une information manquante ou une date douteuse. Conserver un état « à vérifier » si nécessaire. Une licence expirée et les données d'un plugin abandonné restent consultables lorsque les filtres le permettent ; **pas de suppression automatique de fiche, d'observation ou de profil LPC**.
- Le suivi avancé des abonnements et la détection automatique directe auprès d'iLok sont **reportables**. Les anciennes notions de « machine cible », inventaire par machine et conversion de formats restent écartées, malgré l'usage d'un **scan sur le Mac local** pour alimenter la bibliothèque ; ne pas les réintroduire sous ce prétexte.
- Le site/catalogue global **encore présent dans le dépôt** est un héritage à **auditer et migrer non destructivement**. À terme, retirer son périmètre actif **sans laisser de second catalogue général caché** ; aucune suppression immédiate de code ni de données sans preuve de parité et décision explicite.

#### Propositions LIB-72 à valider

- Conserver séparément les observations historiques iLok à type indéterminé. La catégorie retiendrait l’identité individuelle, les déclarations exactes et leur provenance, avec une disponibilité non vérifiée. La requalification resterait explicite. Restent à valider le stockage local, son export chiffré et les règles de rétention.
- Créer des fiches personnelles groupées pour des effets dont le nom, l’éditeur logiciel et l’édition sont documentés. La création d’une fiche serait distincte de l’enregistrement d’une licence et du scan d’installation. Les doublons, variantes ambiguës, instruments et composants restent en vérification ou hors périmètre.

## 2. Gestionnaire des familles musicales de chaînes L-Prep

### 2.1 Familles et couleurs

**Validées : neuf familles principales**, dans cet ordre de référence initial (ordre réorganisable par l'utilisateur) :

1. RYTHMIQUE
2. BASSE
3. KEYS / SYNTH
4. GUITARES
5. INSTRU
6. CUIVRES / VENTS
7. VOIX
8. FX
9. MONITORING

**Sous-familles déjà validées — état du référentiel existant vérifié dans `COLOR_GROUPS` au commit `db35382` :**

| Famille musicale | Sous-familles / variantes reconnues |
| --- | --- |
| RYTHMIQUE | **DRUM**, **PERCUS**, **SPD** |
| BASSE | **BASS**, **SYNTH BASS**, **SUB** |
| KEYS / SYNTH | **KEYS**, **SYNTH**, **SAMPLES** |
| GUITARES | **GTR ÉLECTRIQUE**, **GTR ACOUSTIQUE**, **AUTRES GTR** |
| INSTRU | **INSTRU**, **CORDES**, **AUTRES INSTRU** |
| CUIVRES / VENTS | **CUIVRES**, **SAX / BOIS**, **AUTRES VENTS** |
| VOIX | **LEAD**, **BV / CHŒURS**, **VOIX FX** |
| FX | **REVERB**, **DELAY**, **AUTRES FX** |
| MONITORING | **Aucune sous-famille** : une seule entrée technique `MONITORING` dans la palette actuelle, sans subdivision à créer |

**Particularités validées :** **LEAD blanc (`#ffffff`)** ; autres voix **bleues** (BV / CHŒURS et VOIX FX) ; MONITORING sans sous-famille. Les **valeurs numériques exactes des couleurs ont été vérifiées** dans le module existant [`../lprep/lprep-chain-colors.mjs`](../lprep/lprep-chain-colors.mjs), `COLOR_GROUPS` et `COLOR_CATEGORIES` au commit `db35382`. **Ce module demeure la source technique des couleurs** : ne pas dupliquer une seconde palette ni modifier des valeurs au cours de la documentation. Les choix manuels de couleur et d'ordre priment sur les automatismes.

**Deux axes indépendants à ne pas confondre :** la **famille musicale** (RYTHMIQUE, VOIX, etc.) classe et colore une chaîne d'après son nom ; le **rôle technique** (`Insert`, `FX`, `Monitoring`) décrit sa fonction dans le graphe/routage audio. Ni l'un ni l'autre ne déduit le format mono/stéréo. Le code actuel possède aussi `ROLE_DEFAULT_COLORS` et un comportement prioritaire de certains rôles : auditer cet arbitrage avant d'implémenter les nouvelles règles, sans supposer qu'une famille et un rôle sont interchangeables.

Les **familles, sous-familles, labels et synonymes** se configurent dans les **Paramètres**. Les sous-familles structurent l'identification/couleur, **pas** un second tri automatique. Ne pas reclasser ni recolorer rétroactivement les sessions anciennes lors d'une mise à jour du dictionnaire.

### 2.2 Reconnaissance hors ligne des noms

**Règles validées :**

- Analyse automatique **locale/hors ligne**, sans dépendance serveur.
- **Le premier label reconnu dans le nom, de gauche à droite, détermine la famille.** Il ne s'agit pas de la première catégorie dans une liste de priorité interne.
- Les mots inconnus précédant le premier label reconnu **n'empêchent pas** sa reconnaissance : **aucune interruption** ni fenêtre d'erreur si un label reconnu se trouve plus loin dans le nom.
- Les **expressions composées explicitement définies** sont reconnues en tant que telles. La résolution exacte d'éventuels chevauchements à même position reste à spécifier (voir questions ouvertes).
- Si **aucun label** n'est reconnu, **dès la validation du nom**, proposer immédiatement une **correction orthographique**, une **association à une famille existante** ou **Ignorer**. Ne pas attendre la création finale de la session pour signaler un nom inconnu ; en ajout groupé, voir la fenêtre commune de vérification à §3.
- Une correction orthographique acceptée **modifie le nom** de la chaîne et **n'ajoute pas** de label. **Aucun label ou synonyme nouveau n'est enregistré sans validation explicite.**
- Renommer une chaîne relance la reconnaissance et propose/applique sa couleur automatique **sauf couleur manuelle prioritaire**, **sans déplacer la chaîne**.
- Nouvelles chaînes : insertion selon **l'ordre personnalisable des familles** ; **à l'intérieur d'une famille, conserver l'ordre de création**. Les déplacements manuels sont prioritaires.
- **L'AutoPatch dépend exclusivement de l'ordre visuel réel** des chaînes, non d'un ordre recalculé par familles ou labels.
- **Interdiction de déduire ou modifier le format mono/stéréo à partir d'une famille, d'un label ou d'un nom.** Les formats sont des décisions explicites de session.

### 2.3 Compatibilité avec l'implémentation actuelle

Le module historique de couleurs fait déjà de la reconnaissance d'alias et dispose des neuf familles ; sa logique actuelle privilégie certains alias personnalisés ou catégories prédéfinies. **Elle n'implique pas que la règle « premier label de gauche à droite » est déjà réalisée.** Avant toute adaptation : auditer les priorités, les surnoms composés, la provenance d'une couleur manuelle et les tests de non-régression. **Aucune modification ici ne doit interrompre le chantier `.rack2`.**

## 3. Création de session et ajout groupé

**Validé :**

- Réutiliser **le même tableau de création de session** pour **ajouter plusieurs chaînes** dans une session existante. Les capacités du tableau d'origine sont conservées dans les deux contextes (noms, rôles/formats explicites, couleurs, possibilités existantes), sans doublon de logique.
- Permettre le **glisser-déposer des lignes** dans les deux tableaux : création et ajout groupé.
- Pendant un ajout groupé, regrouper les labels inconnus dans **une seule fenêtre de vérification** (correction, association, ignorer), plutôt que des dialogues répétés.
- L'ajout conserve **toutes les chaînes, connexions et affectations préexistantes**, sans changement implicite de l'ordre manuel ni des états opaques.
- **Création transactionnelle du lot — décision validée :** si une erreur bloquante subsiste, **aucune chaîne du lot n'est créée partiellement** ; toutes les validations obligatoires précèdent la création, et un échec doit préserver l'état antérieur. Cela s'applique à la création groupée de session et à l'ajout groupé. **La stratégie technique et l'ergonomie de confirmation/annulation restent à concevoir.**
- **Pas de boutons `+` entre les chaînes** du constructeur.

**À concevoir :** disposition de la fenêtre collective de vérification des labels de chaîne, traitement des doublons/collisions, aperçu du placement, mécanisme transactionnel, rollback et modalités d'annulation. Les détails ne sont pas des choix techniques déjà validés.

### 3.1 MULTI-01 — multisélection des chaînes (validée le 21/11/2026)

- **Clic simple** sur une chaîne : ne sélectionner qu'elle ; **Maj + clic** : sélectionner la plage comprise entre l'ancre et la chaîne cliquée selon **l'ordre visuel** ; **Cmd + clic** : ajouter/retirer une chaîne de la sélection. Même comportement dans les vues **horizontale et verticale**.
- En sélection multiple, proposer seulement les **propriétés réellement communes et pertinentes** : **couleur** et **groupe de compensation de délai**. Les propriétés hétérogènes affichent « **Valeurs différentes** » jusqu'au choix d'une valeur commune. **Patch et nom/label individuels indisponibles** dans ce mode.
- Un **double-clic sur un plugin de la bibliothèque** vise toutes les chaînes sélectionnées et insère une **nouvelle instance en fin de chaque chaîne**, sans réorganiser les plugins préexistants.
- **Atomicité : tout ou rien** pour une opération groupée. Si une chaîne ne peut pas recevoir la modification, aucune autre ne doit être modifiée. Pour des `.rack2` natifs, **refuser** plutôt que produire une écriture insuffisamment démontrée ; préserver l'original et les données opaques.
- **État d'implémentation rapporté, NON revalidé ici :** Dev a communiqué un lot `MULTI-01`, avec **78 tests ciblés réussis** sur son environnement et un installateur préparé ; **installation locale, suite complète et essais LiveProfessor non confirmés dans cette discussion**. L'ajout natif de plugins et l'édition native des groupes DLY demeuraient **protégés en lecture seule**. Seul `L-PREP-STATE.md` actualisé après vérifications pourra qualifier les parties réellement livrées/testées.


## 4. Routage audio, Patch et modèles

- **Validé :** représentation explicite des ports, canaux, destinations, chaînes, routages et AutoPatch. Différencier chemin principal, auxiliaires et sidechains si le format le permet réellement ; éviter toute modification non demandée.
- **Validé :** les entrées/sorties, formats mono/stéréo et ressources sont configurables **par session**. Ni famille ni label ne déterminent la largeur audio.
- **Validé :** les modèles de chaînes / ensembles de chaînes et routages sont réutilisables ; préserver ce qui est techniquement récupérable. Le détail d'un rappel partiel des états reste **à concevoir/tester**, non promis en V1.
- **Validé :** le Patch natif `.rack2` et l'import/export sûr sont **prioritaires immédiatement** ; construire d'abord des opérations minimales prouvées par tests, puis les relier à l'UI.
- **ClearPatch validé :** après confirmation explicite, retirer intégralement les connexions du Patch en une transaction atomique. Si une connexion ne peut pas être retirée avec certitude, refuser le lot entier et conserver le Patch intact. ClearPatch n’autorise ni suppression partielle silencieuse ni altération des plugins, chaînes, snapshots, MIDI ou données opaques.
- **État non patché valide :** une chaîne ou une session sans raccordement est volontairement admissible. Ne pas afficher d’avertissement pour ce seul motif ; signaler seulement une incompatibilité ou une opération demandée qui ne peut pas être satisfaite.
- **Premier Patch qualifié le 26/11/2026 :** sur la base vierge attestée, L-Prep peut créer après revue explicite le couple indissociable **Virtual Input 1 → unique Insert vide mono 1→1 → Virtual Output 1**. L’application est atomique, sur copie, et refuse tout état périmé ou partiel. Cette décision ne qualifie aucun autre canal, plusieurs Inserts, les formats 2→2 et 1→2, ni un Insert contenant un plugin.
- **Sécurité historique maintenue — remplacement éventuel des `.rack2` :** aucun écrasement d’un fichier `.rack2` existant n’est autorisé dans la V1. Les modifications sont exportées vers une **copie distincte**. Si un remplacement était un jour explicitement décidé, il devrait exiger **une confirmation explicite**, **une sauvegarde horodatée vérifiée**, **une validation préalable de l’intégrité**, **une écriture atomique** et **un refus complet** si la conservation des plugins, snapshots, routages ou données inconnues n’était pas démontrée. Cette clause de précaution **n’autorise pas** le remplacement aujourd’hui.
- **À concevoir :** gestion des connexions complexes/multicanaux, sidechains, différences entre snapshots, représentation des ambiguïtés, règles de création/suppression de points ; les fichiers incompatibles restent en lecture seule.

### Modèles multi-chaînes JSON — décisions validées le 25/11/2026

Ces quatre décisions remplacent les règles antérieures contradictoires pour l’application d’un modèle multi-chaînes.

1. Enregistrer la sélection dans l’ordre visuel avec les noms, familles, couleurs, formats explicites, plugins et informations structurelles disponibles. Conserver les connexions entre chaînes sélectionnées et représenter les liaisons externes comme interfaces à résoudre.
2. Ajouter le bloc en fin de session, dans son ordre enregistré, avec de nouveaux identifiants. Le placement par familles ne s’applique pas au bloc. Les chaînes existantes gardent leur position et les liens internes du modèle sont restaurés.
3. Pour chaque interface externe, demander explicitement une E/S virtuelle compatible ou « Laisser non raccordée ». Aucun raccordement par défaut ou déduit du nom ou de la famille.
4. Présenter le bloc et ses raccordements dans un aperçu avant confirmation. L’application est atomique et préserve les données préexistantes. Un choix invalide, un aperçu périmé ou une annulation écarte le lot entier.

Le périmètre validé est le modèle structurel JSON. Les états internes des plugins AU et leur reprise dans un fichier natif restent soumis aux preuves LiveProfessor distinctes.

Le remplacement d’un plugin référencé par un modèle suit la règle de remplacement sécurisé de §0.1 : choix explicite d’une variante compatible, aperçu, atomicité et conservation intégrale en cas de refus. Une référence indisponible ne justifie aucune substitution automatique.

Le rapprochement demandé le 25/11/2026 autorise l’application structurelle à une copie `.rack2` existante par composition des opérations natives déjà attestées. Pour ce parcours, conserver l’ordre du bloc en fin de session, les choix explicites, l’aperçu et l’atomicité. Refuser le modèle entier dès qu’une partie requiert une opération hors du périmètre attesté.

### Résolution automatique des donneurs AU — décision validée le 25/11/2026

L’insertion normale d’un plugin, seul ou dans un modèle, résout automatiquement les donneurs AU. L’utilisateur choisit le plugin et la destination, puis confirme un aperçu global. Le choix des donneurs, fichiers témoins et UID relève du moteur. Cette décision remplace la proposition de choix d’un donneur par occurrence.

Vérifier chaque occurrence dans l’ordre, sur le candidat courant, avec les preuves et gardes natives existantes. Des candidats multiples ne sont départagés que si leur équivalence est démontrée et selon une priorité déterministe. Une preuve absente, ambiguë, devenue indisponible ou incompatible suspend le bloc entier. Les UID attestés sont conservés et les collisions bloquent l’opération. L’application est atomique après revue explicite.

Plusieurs occurrences peuvent partager la même identité de produit et de variante AU. Chaque instance doit porter son propre UID natif, cohérent dans ses représentations principale et snapshot. La qualification reste liée au type de destination et à la position de l’insertion. Un témoin d’empilement n’atteste pas implicitement une insertion en tête d’une autre chaîne. Aucun remappage d’UID n’est autorisé par cette décision. L’égalité des chunks AU ne suffit pas à établir l’équivalence de deux donneurs : la validation doit aussi couvrir les identifiants, l’état natif et le résultat complet de la greffe sur la destination prévue.

### 4.1 Règles de Patch rapide et de routage à préserver (historique compatible)
<!-- L-PREP-UX09-20261121 -->
**Complément UX-09 demandé le 21/11/2026 — ergonomie du Patch rapide natif :** noms des sorties/entrées des autres chaînes lisibles sur plusieurs lignes ; **Option + clic** sur une cellule IN/OUT pour vider uniquement ce canal sans ouvrir le sélecteur ; ressources déjà utilisées ailleurs légèrement mises en évidence dans le sélecteur, sans les rendre indisponibles. Les sorties réservées et connexions inconnues restent protégées. Une intention validée ne préjuge pas de sa validation en situation réelle.


- **Patch rapide :** lecture de haut en bas ; pour la stéréo, **L et R sur deux lignes** avec une case par canal ; en mono, **un seul champ**. Une chaîne mono→stéréo a une entrée et deux sorties distinctes. Le détail complexe s'ouvre en **dépliant la chaîne**, sans transformer le Patch rapide en schéma de câbles.
- **AutoPatch :** s'appuie sur **l'ordre visuel réel**, conserve les placements manuels et emploie les formats explicitement sélectionnés. Organisation des paires stéréo en **impair→pair** lorsqu'elle est pertinente (1/2, 3/4, etc.), pas de paire traversant deux blocs. Les capacités et canaux disponibles sont **configurés par session**. Si les ressources ne suffisent pas, **signaler et laisser non affecté**, ne pas inventer une connexion.
- **FX :** prendre en charge la distinction entre une entrée mono et une sortie stéréo. Dans un cas reconnu comme adapté, un départ mono peut alimenter **L/R avec le même canal entrant** (ex. 17/17), avec retour stéréo distinct (ex. 17/18) ; ne pas généraliser sans vérification de compatibilité LP. Les FX stéréo natifs restent possibles.
- **Sidechain :** distinguer signal principal et auxiliaire, y compris un SC externe depuis la console. Si un plugin interrompt la continuité du signal auxiliaire, signaler le point de rupture et **proposer** une restructuration vérifiable (par ex. plugin indépendant en aval), **jamais l'appliquer silencieusement**. Le détail déplié doit exposer les véritables connexions et sorties finales ; modifier **uniquement la sortie principale demandée** sans détruire les départs auxiliaires ni SC. Toute restructuration dépend des possibilités réelles du `.rack2`.
- **Routage MUSIQUE :** pour le profil historique d'exemple **32 E/S**, les **sorties virtuelles 31–32** sont prévues comme réservation musicale, pas les entrées 31–32 ; ligne « MUSIQUE » dans le Patch rapide **seulement si activée**. Ne pas transformer ce choix de profil en invariant pour toutes les capacités de session.
- **Compensation de délai par rôle** : chaînes **Insert → groupe 1 par défaut** ; **FX et Monitoring → aucun groupe par défaut**, modifiables explicitement, indépendamment de la famille musicale et du format audio. Les modifications natives dans un `.rack2` nécessitent tests et preuve de sécurité.
- **Synthèse de raccordement console ↔ LP : objectif validé ; format validé = tableau**, et **non** schéma graphique. La présentation exacte n'a pas été validée et la priorité reste à décider ; préserver les choix de routing spécifiques à une session et à l'interface du jour.

<!-- L-PREP-PATCH10N-VISION-20261121 -->
### 4.2 Choix des variantes de plugins — validé le 21/11/2026

**Décision fonctionnelle validée explicitement par l’utilisateur le 21/11/2026 (PATCH-10N) :**

1. **Une seule fiche par produit** dans la bibliothèque personnelle. Les identités des variantes restent distinctes (p. ex. F6 et F6-RTA ; AU et VST3 ; mono et stéréo). Ne jamais fusionner des identités par simple ressemblance du nom ni convertir les formats AU ↔ VST3.
2. **Au moment de l’insertion**, présélectionner une variante mono/stéréo cohérente avec les formats explicites de la chaîne, **seulement si sa compatibilité réelle est établie**. Un suffixe `(m)` ou `(s)` n’est pas une preuve suffisante ; les chaînes mono→stéréo et les formats inconnus doivent rester protégés jusqu’à validation.
3. **Préférences mémorisées par produit :** format hôte AU/VST3 préféré et édition préférée (p. ex. F6-RTA ou F6), lorsque ces choix sont effectivement disponibles. La préférence influence le choix proposé, mais ne convertit pas les plugins et n’écrase ni les choix explicites ni les instances existantes.
4. **Une seule variante réellement utilisable :** insertion directe possible, sans dialogue additionnel ; **plusieurs variantes utilisables :** afficher le sélecteur, éventuellement prérempli par les préférences mais laissant toujours un choix manuel. Une variante indisponible ou non vérifiée n’est pas choisie silencieusement.
5. **Sécurité native :** une variante détectée dans un `.rack2` ne prouve pas une installation locale, une licence active ou la compatibilité d’une recette d’écriture. Les prérequis et les identifiants techniques doivent être confirmés séparément ; aucune écriture native non validée. Aucun original `.rack2` ne doit être écrasé.

**Développement et tests :** suivre `L-PREP-STATE.md`. Cette décision d’ergonomie n’affirme pas que le sélecteur est déjà raccordé à l’interface, ni que les préférences sont déjà enregistrées durablement.

## 5. Priorités et frontière V1

À la reprise, la V1 vise un parcours complet hors ligne, de la création ou de l’ouverture directe d’une session au constructeur jusqu’à l’export manuel d’une copie `.rack2`. L’ajout depuis la bibliothèque, le Patch et la réutilisation de presets suivent les limites de compatibilité documentées dans STATE. Les diagnostics techniques restent internes. La pause conserve les suites de travail de chaque lot.

L’API de LiveProfessor 27 reste une piste expérimentale. Une exploration future peut évaluer la lecture locale des chaînes, du Patch et des informations de plugins que l’API exposerait. Ces possibilités sont des hypothèses à tester. La V1 reste indépendante de l’API, d’une connexion réseau et d’une instance LiveProfessor ouverte.

| Priorité | Périmètre | Statut produit |
| --- | --- | --- |
| P0 — Continuité | Sécurisation `.rack2` : lecture, copie, métadonnées, Patch natif et tests réels LP | **En pause** (voir STATE) |
| P0 — LPC | Maintenir le contrôle LiveProfessor, MIDI et profils, poursuivre les validations F6 sans détruire les acquis | **Développement prioritaire dans `regieface/lpc`** |
| P1 — L-Prep | Constructeur visuel fiable, chaînes, formats explicites, AutoPatch, modèles, import/export manuel | **Socle V1** ; état détaillé dans STATE |
| P1 — Bibliothèque | Scan local exclusivement manuel, bibliothèque unique à 2 filtres, fiches minimales, import CSV iLok, file de vérification reprenable | **Cible consolidée 26/11** ; ne pas réintroduire de scan automatique |
| P1 — Familles | Reconnaissance hors ligne, Paramètres, ordre, couleur manuelle, vérification labels inconnus | **Planifier progressivement**, sans bloquer P0 |
| P1 — Lot | Tableau de création/ajout groupé ; **MULTI-01** pour sélection multiple et opérations partagées | Conception validée ; installation et tests complets de MULTI-01 à vérifier dans STATE |
| P2 — Après V1 | Éditeur graphique MIDI avancé, gestion avancée abonnements, analyse CPU/latence, comparaison, diagnostics enrichis, overlays LPC expérimentaux | **Reportables / à reprioriser** |

La migration de l'ancien catalogue global doit être **non destructive après audit des dépendances** : conserver données et fonctionnalités historiques tant que les usages actuels ne sont pas remplacés et vérifiés. **L'état final visé est son retrait du périmètre actif**, sans catalogue caché permanent. Aucune suppression massive du code ou des données sur la seule base de la vision.

## 6. Orientations remplacées ou abandonnées

| Ancienne orientation | Décision actuelle | Source historique |
| --- | --- | --- |
| « PluginLib » comme application globale de catalogue et conception de mix | **L-Prep** = constructeur ; **PluginLib personnel** = bibliothèque de L-Prep ; **LPC** = contrôleur indépendant | `PRODUCT_VISION.md`, sections 1–5 |
| PLC / PluginLib Controller (nom provisoire) | **LPC / L-Prep Controller** (nom validé) ; préserver les chemins et identifiants techniques jusqu'à migration explicite | `PRODUCT_VISION.md`, sections 4–5 |
| Synchronisation structurelle bidirectionnelle LP ↔ application | **Écartée du périmètre** : import/export manuel `.rack2` ; pas de sync temps réel | `PRODUCT_VISION.md`, 3.2 et 5 |
| Catalogue exhaustif, puis collection personnelle sans scan | **Bibliothèque unique des plugins installés et/ou licenciés**, 2 filtres de statut cochés par défaut ; création automatique et enrichissement web ; retrait du catalogue mondial après migration sûre | Décisions du **21/11/2026** |
| Synchronisation automatique directe iLok et scan local automatique | **Import manuel CSV iLok** et **scan local déclenché manuellement** ; pas de droits présumés, aucune collecte au démarrage ou en arrière-plan | Décision consolidée du **26/11/2026** |
| Gestion de plusieurs machines, profils d'inventaire par ordinateur | **Abandonnée** pour L-Prep ; entrées/sorties définies par session | Structures techniques actuelles de L-Prep |
| Conversion AU/VST3 automatique | **Abandonnée** | Nouvelle décision du 20/11/2026 |
| Edition des paramètres internes des plugins depuis L-Prep | **Hors périmètre** ; états préservés de façon opaque | Nouvelle décision du 20/11/2026 |
| Déduire automatiquement mono/stéréo d'une famille ou d'un label | **Abandonné explicitement** ; format saisi explicitement | Nouvelle décision du 20/11/2026 |
| Tri automatique à l'intérieur d'une famille | **Écarté** : conserver l'ordre de création, sauf déplacement manuel | Nouvelle décision du 20/11/2026 |
| Ajouter des boutons `+` entre chaînes | **Écarté** : tableau commun et ajout groupé | Nouvelle décision du 20/11/2026 |
| PLC contrôleur général des cues et ViewSets | **Toujours écarté** : LPC centré plugins/MIDI ; ne pas réintroduire une intégration console particulière | `PRODUCT_VISION.md`, 4.1/8 |
| Bibliothèque en onglets « Installés / Mes licences / Archives » | **Remplacée par une bibliothèque unique** et uniquement deux filtres indépendants `Licence active` / `Installation présente` (cochés par défaut) | Décision du 21/11/2026 |
| Validation manuelle de chaque nouvelle fiche | **Remplacée par enrichissement automatique des données vérifiées**, arbitrage humain pour ambiguïtés et contradictions ; file persistante pouvant être différée | Décisions du 21/11/2026 |
| Suggestions de latence/CPU, analyse sidechain, « Save All Recall Partial » comme livrables immédiats | **À requalifier ultérieurement** ; conserver l'idée si compatible, sans la présenter comme V1 validée | `PRODUCT_VISION.md`, 3.3–3.6 |

Les règles historiques compatibles (fiabilité live, ciblage d'une instance, niveaux de preuve, protection des profils, mesures sourcées) demeurent des **principes de précaution** et non des fonctionnalités considérées comme livrées.

## 7. Questions ouvertes et sujets de conception

1. **Chevauchement de labels** : si deux règles débutent au même caractère, comment départager un label composé explicite et un synonyme court ? Proposition à valider : préférer la plus longue expression explicite à position égale, sans modifier la règle globale gauche → droite.
2. **Preuve de couleur manuelle** : où mémoriser ce choix pour qu'un renommage ou un import ne l'efface pas, tout en préservant les `.rack2` ?
3. **Fenêtre de vérification d'ajout groupé** : ordre, annulation, erreurs partielles, correction orthographique versus association ; quel niveau de prévisualisation ?
4. **Migrations** : comment démanteler progressivement les notions « machine » et catalogue global dans l'UI de L-Prep sans supprimer des projets, ressources ni réglages existants ?
5. **Patch `.rack2` complexe** : étendre les opérations testées au-delà du format LP 2026.1.0 sans altérer snapshots, points MIDI ou données inconnues ; validation manuelle LP obligatoire.
6. **LPC** : maintenir les profils historiques pendant le renommage public ; planifier la vérification OSC/AX et les capacités réelles de LiveProfessor actuel ou futur.
7. **Après V1 / calendrier** : fixer **la priorité et la présentation** du tableau de raccordement console↔LP (**son utilité et sa forme tableau sont déjà validées**), ainsi que l'analyse CPU/latence, l'éditeur MIDI avancé et la gestion avancée des abonnements.
8. **Bibliothèque 21/11** : identifier de manière robuste les produits détectés sous plusieurs formats, l'état « licence inconnue », la gestion des scans incomplets, les sources contradictoires et les performances des enrichissements de gros lots. La file manuelle est validée, **son interface et les commandes de recherche automatique** restent à concevoir.
9. **MULTI-01** : vérifier installation réelle, tests complets, invariants transactionnels et cas `.rack2` avec Dev avant de changer les statuts de livraison dans STATE ; ne pas autoriser d'insertion native de plugins ou de groupe DLY sans preuve.
10. **Maquettes historiques** : vérifier en situation les dimensions du constructeur et les contraintes d'adaptation d'écran, sans réactiver « Catalogue » ni « Machines ».

### Prochaine décision de conception proposée

**À réexaminer après décision explicite de reprise.** Côté conception, restent ouverts les détails de la fenêtre de labels inconnus, les collisions de labels composés, la persistance d’une couleur manuelle et les modalités de traitement des gros lots d’enrichissement de fiches. Ces détails ne conditionnent pas la reprise des développements déjà engagés.

## 8. Références, compatibilité et journal

- **Canonique conception :** ce fichier `docs/L-PREP-VISION.md`.
- **Canonique technique et reprise :** [`docs/L-PREP-STATE.md`](L-PREP-STATE.md).
- **Héritage produit :** [`PRODUCT_VISION.md`](../PRODUCT_VISION.md), v0.1 du 17/11/2026. Il contient des détails historiques utiles, **non prescriptifs** lorsqu'ils divergent de ce document.
- **Architecture :** [`ARCHITECTURE.md`](../ARCHITECTURE.md) ; **état/tâches historiques :** [`STATUS.md`](../STATUS.md), [`TASKS.md`](../TASKS.md) ; **modèle de classement des traitements PluginLib :** [`CLASSIFICATION_MODEL.md`](../CLASSIFICATION_MODEL.md).
- La palette source de L-Prep ne doit pas être copiée en constantes dans les documents : [`lprep/lprep-chain-colors.mjs`](../lprep/lprep-chain-colors.mjs).

**Journal des décisions**

- **2026-11-17** — Ancienne vision `PRODUCT_VISION.md` v0.1 : catalogue global et PLC ; certaines orientations sont désormais remplacées.
- **2026-11-20** — Consolidation des décisions de « Vision & Conception » : L-Prep hors ligne `.rack2`, LPC autonome, bibliothèque personnelle, neuf familles et reconnaissance gauche→droite, ajout groupé, formats explicites, suppression des orientations écartées.
- **2026-11-20 (révision v1.1)** — Sous-familles vérifiées dans la palette existante, rôles distincts, clarification de la reconnaissance des noms, création groupée transactionnelle, héritage LPC préservé, gestion prudente des droits iLok et retrait futur du catalogue général actif. **Aucun changement fonctionnel dans cette révision documentaire.**
- **2026-11-20** — Création de deux références canoniques séparées (vision / état). Cette mise à jour **ne modifie pas le code** et ne prouve pas l'intégration des nouvelles décisions.
- **2026-11-21 — Vision v1.2 explicitement validée** : consolidation des choix historiques compatibles (interface constructeur, création de session, Patch rapide, DLY, LPC, projets et sauvegardes), intégration de **MULTI-01** et des décisions nouvelles de bibliothèque : **scan local**, fiches créées automatiquement, **enrichissement web progressif**, arbitrage humain uniquement des ambiguïtés, **file manuelle reportable et persistante**, deux filtres indépendants cochés par défaut. **La validation documentaire ne prouve ni développement, ni test fonctionnel, ni commit de code.**
- **2026-11-26 — Consolidation Vision & Conception** : priorité au parcours V1 complet, conservation de la fenêtre de création, règles AutoPatch/ClearPatch et état non patché, scan local exclusivement manuel, remplacement sécurisé, poussoirs LPC V1, fader reporté, profils manuels assistés et identité visuelle officielle. Ces décisions remplacent les formulations antérieures contradictoires ; leur état de développement reste exclusivement dans STATE.

**Entretien :** mettre à jour ce document à chaque décision validée/abandonnée importante et avant passation ; reporter dans `STATE` toute décision reçue mais encore non intégrée. Les documents historiques ne doivent pas être effacés ni servir de deuxième source de vérité active.


## Annexe A — Cahier d'ergonomie compatible du constructeur L-Prep

**Source historique :** PDF *PluginLib — Vision & Conception*, p. **493–496**, dernières décisions complémentaires des 20–21/11. **Historique compatible à préserver, non preuve d'implémentation.** Ce cahier a été expurgé des anciens onglets Catalogue et de la « machine cible » ; les seules capacités d'installation locale de la bibliothèque ne réintroduisent pas un gestionnaire de machines.

### A.1 Vue d'ensemble et dimensions de référence

- **Thème clair**, barre supérieure **compacte sur une seule ligne** avec projet/session, fréquence de la session, validation du routing, Undo/Redo, orientation et accès au Patch rapide. Ni machine cible, ni inventaire matériel.
- Plusieurs chaînes **visibles simultanément**, orientation **horizontale par défaut**, bascule verticale possible. En horizontal, bandeau d'identification fixé à gauche ; en vertical, bandeau en haut de chaque colonne. Pas de vue qui restreint artificiellement l'écran à une seule chaîne.
- Chaînes horizontales : **100 px de haut**, **4 px entre chaînes** ; bandeau d'identification **100 px de large par défaut**, ajustable à la souris, affichant nom, famille/couleur, formats, DLY, visibilité et accès aux réglages. Sélection clairement marquée. En cas de **multisélection**, l'interface doit marquer chaque chaîne choisie sans ambiguïté ; les contours historiques étaient bleus.
- Miniatures réelles de plugin : largeur de référence **100 px**, proportions conservées sans recadrage, nom sous l'image, **4 px d'espacement**. Un plugin bypassé est distinguable (atténuation + signe Bypass). Longueur de chaîne variable ; **défilement horizontal commun sous les chaînes**, bandeaux fixes pendant le déplacement.
- Panneau **gauche** de réglage de chaînes : **180 px par défaut**, redimensionnable, escamotable, fermé par défaut et ouvert à la demande. Panneau **droit** de bibliothèque : **320 px par défaut**, redimensionnable, escamotable, fermé par défaut, onglet d'ouverture toujours visible. Les panneaux **réduisent** la largeur de travail disponible, ils ne **recouvrent pas** les chaînes.
- Panneau de bibliothèque : recherche, **deux seuls filtres visibles par défaut** `Licence active` / `Installation présente`, cochés ; recherche technique par type/sous-type à conserver comme capacité mais **sans multiplier les filtres visibles** tant que sa présentation n’est pas validée. **Pas d'onglet Catalogue**. Lignes de plugins compactes de **56 px de haut** avec miniature, nom, fabricant et latence au taux de la session si connue ; accès à la fiche détaillée. Le statut de licence n'est pas déduit de la présence locale.

### A.2 Gestes et modifications

- Déplacer les chaînes par glisser-déposer du bandeau ; réorganiser les plugins par glisser-déposer de leur miniature ; indiquer visuellement le point d'insertion (repère pointillé dans le cahier historique). Insérer depuis la bibliothèque par glisser-déposer ou **double-clic en fin de la ou des chaînes sélectionnées**, en respectant les règles transactionnelles de MULTI-01.
- Suppression d'un plugin par menu contextuel ; suppression de chaîne par menu contextuel **avec confirmation** ; Undo/Redo pour les opérations réversibles vérifiées. Toute opération qui touche au contenu natif `.rack2` reste conditionnée aux garanties de conservation.
- **Ne pas ajouter de boutons `+` entre les chaînes.** Le cahier ancien ne prévoyait qu'un `+` sous la dernière chaîne ; la décision plus récente privilégie la **réutilisation du tableau commun pour l'ajout groupé**. L'emplacement final du déclencheur d'ajout reste à harmoniser avec cette décision récente ; ne pas réintroduire la création immédiate sans tableau comme un impératif contradictoire.
- Les dimensions sont des **références ergonomiques validées historiquement**, pas une autorisation de casser une vue déjà fonctionnelle ni une promesse de rendu identique sur tout écran. Ajustements nécessaires à l'accessibilité/résolution à contrôler en UI.

## Annexe B — Création d'une session et ajout groupé : détail du tableau

**Source historique :** PDF p. **511–514**, complété par les décisions plus récentes de la Vision v1.1 et MULTI-01. Conserver les comportements compatibles ; remplacer l'ancien choix « machine cible / profil d'environnement » par **E/S définies par session**.

- **Une seule fenêtre claire et compacte**, centrée, non un assistant à étapes. Taille stable, lignes du tableau défilant verticalement ; titre, compteurs et action « Créer la session » demeurent visibles.
- **Nom de session obligatoire**, champ initialement vide ; noms des chaînes à renseigner. **Compteurs Insert, FX, Monitoring à zéro**, ajustant les lignes. Retrait d'une ligne déjà renseignée avec confirmation, retrait d'une ligne vierge direct. Une **session sans aucune chaîne** est autorisée, si son nom est renseigné.
- Tableau éditable unique : **Type / Nom / Entrée / Sortie / Preset / Couleur / DLY**. Entrée et sortie sont des sélections **indépendantes**, avec **stéréo proposée initialement** mais toujours modifiable manuellement et **jamais déduite du nom/famille** ; preset facultatif ; couleur suggérée mais modifiable ; **DLY Insert=1, FX/Monitoring=aucun** initialement.
- Fréquence d'échantillonnage et nombre d'entrées/sorties **choisis par session** ; exemples historiques **48/96 kHz** et **32 E/S**, sans imposer une machine cible ni un parc matériel. Les restrictions exactes du format LP restent à confirmer techniquement.
- Afficher un **indicateur d'occupation** des canaux et les réservations de sortie prévues dans le profil. Si la capacité est insuffisante, **afficher un avertissement et conserver les connexions manquantes non affectées**, au lieu d'inventer une paire ou de bloquer sans explication. Les validations métier obligatoires et l'atomicité de création du lot sont maintenues ; ne pas confondre « routing incomplet averti » avec « échec bloquant ».
- Après création, ouverture du **constructeur** ; le **Patch rapide reste facultatif**. Le **même tableau** sert aux nouveaux lots de chaînes dans une session existante, avec glisser-déposer des lignes, vérification collective des labels inconnus et transaction **tout ou rien** pour le lot ; préserver toutes les chaînes et connexions préexistantes.

## Annexe C — LPC : ergonomie et objectifs de contrôle avancés

**Source historique :** PDF p. **26–46, 126–152, 540–551**. **Ne confondre ni des objectifs historiques avec une implémentation testée, ni le contrôle direct en live dans LPC avec une édition structurelle des plugins par L-Prep.**

- **Génération assistée d'un profil LPC** : identifier les paramètres effectivement exposés, proposer une disposition proche de la **GUI réelle** du plugin, donner priorité aux paramètres utiles en live, puis permettre de retoucher facilement le mapping. Des commandes très occasionnelles peuvent rester à la souris. Les choix de modèles génériques de profils par famille ne sont pas figés.
- **Profils manuels assistés en V1 :** chaque affectation reste choisie ou validée par l’utilisateur à partir de paramètres réellement relevés. L’assistance peut préparer et contrôler le profil, jamais inventer un identifiant, une plage, une unité ou une correspondance. Les huit poussoirs d’encodeurs font partie des contrôles assignables V1 ; le fader n’en fait pas partie.
- **Navigation multibande** : possibilité d'une **page par bande** (ex. F6) ; idéalement pages dynamiques ne montrant que les bandes existantes, alternative de pages préconfigurées si les identifiants exposés le permettent. A/B naviguent parmi les pages utiles ; aucun remapping silencieux de bande lorsque le plugin réindexe ses paramètres.
- **Objectif souhaité, faisabilité à éprouver par plugin** : après la dernière bande, une page distincte **« Nouvelle bande »**, **sans création lors de la simple navigation** ; création uniquement sur action volontaire. **Suppression** accessible depuis LPC seulement avec **appui long puis confirmation explicite**, possibilité d'annuler. Ces opérations ne sont **pas** garanties par les protocoles MIDI/OSC/AX existants et ne sont **pas des fonctions d'édition dans L-Prep**.
- **Présentation LPC compacte** : bandeau de contrôle lisible à positionner au plus près de la GUI active et du X-Touch, disposition des encodeurs et deux rangées de huit boutons cohérentes avec la surface. Certains éléments graphiques transitoires/configurables ont été envisagés ; ne pas les transformer en prérequis de première livraison.
- **Repères de couleur sur la GUI active**, associés aux commandes physiques : objectif ergonomique conservé, **expérimental** tant que les contraintes d'accessibilité/surcouche et la stabilité de ciblage ne sont pas démontrées. N'affecter **jamais** des GUI inactives ou toutes les instances du même modèle.
- **Export du pack LPC :** choix historique validé d'**exporter en un clic tous les profils validés**, brouillons exclus, avec identité et compatibilité/version selon les besoins techniques. LPC doit pouvoir utiliser ce pack **sans ouvrir L-Prep**. Conserver les profils existants lors de la migration des noms historiques PLC→LPC ; l'éditeur graphique avancé de surfaces reste **reportable**.

## Annexe D — Projets, sauvegardes, fiabilité et raccordement

**Sources historiques :** PDF p. **47–58, 82–86, 362–365, 515–552**, décisions de simplification p. **597–605** ; à respecter dans cet ordre chronologique.

- **Accueil orienté projets/sessions récentes** et préférences dans une fenêtre **Paramètres** distincte. Modifications de préférences non rétroactives sur les sessions existantes sans choix explicite. Aucune rubrique « Machines ».
- **Autosauvegarde JSON V1 — décision validée.** Active par défaut, elle enregistre après **5 secondes d’inactivité** suivant une modification et regroupe les modifications rapprochées. L’indicateur affiche « Modifications non enregistrées », « Enregistrement… », « Enregistré » ou « Échec de sauvegarde ». Une révision concurrente empêche la publication. Un échec conserve le travail affiché et permet une nouvelle tentative. Une demande devenue périmée après un changement de projet ou de contexte ne doit pas remplacer le projet actif.
- **Restauration volontaire des versions sûres.** Conserver le travail courant avant la publication de la version choisie, garder les versions précédentes et maintenir Undo/Redo pour les changements ordinaires. Les propositions de conservation longue et de synchronisation restent à étudier. L’autosauvegarde s’applique au JSON. Tout export natif `.rack2` passe par une nouvelle copie volontaire.
- **Création native sans fichier de départ utilisateur — validée.** « Nouvelle session .rack2 » ouvre une base vierge native qualifiée dans LiveProfessor, sans affectation à un périphérique audio personnel ni contrôleur OSC actif. L’utilisateur exporte une copie volontairement. Le périmètre de création est limité aux opérations natives attestées.
- **Travail natif et fermeture — décision validée.** Les modifications non sauvegardées sont signalées. À la fermeture ou au changement de session dans L-Prep, proposer **Enregistrer**, **Ne pas enregistrer** et **Annuler**. Enregistrer produit manuellement une nouvelle copie `.rack2`. Ne pas enregistrer abandonne les modifications. Annuler conserve le travail ouvert. La récupération automatique des brouillons natifs est refusée. Cette décision remplace toute proposition antérieure de conservation et de reprise automatiques d’un brouillon natif.
- L’interface distingue **« Travail enregistré dans L-Prep »** pour le stockage interne et **« Copie .rack2 exportée »** pour l’export natif explicite. L’autosauvegarde JSON reste réservée aux projets JSON ouverts explicitement.
- **Tableau de raccordement console ↔ LiveProfessor** : besoin et **forme tabulaire** déjà validés ; l'utilisateur n'avait **pas validé** l'exemple de présentation initial. Les colonnes, conventions, options d'export et le calendrier restent ouverts. Il ne s'agit **pas** d'une fonctionnalité de synchronisation avec des consoles spécifiques.
- Pour la **fiabilité des plugins**, enregistrer incidents, versions et contexte de mesure, conserver l'historique même après correction et prévenir des problèmes non résolus dans les recherches de bibliothèque. Une version plus récente n'implique **jamais** que le problème soit corrigé sans test dans l'environnement réel.

## Annexe E — Consignes de passation vers Développement

1. Ce document constitue la **Vision v1.2 validée**, mais n'est ni un `git status`, ni une preuve d'installation, ni une consigne de refonte intégrale. Toute modification documentaire doit préserver le travail local ; `STATE` doit être actualisé à partir des preuves réelles de code et de tests, sans confondre validation fonctionnelle et développement.
2. Avant toute action de développement, vérifier l'actualité de `docs/L-PREP-STATE.md`, l'arbre Git du Mac, le patch natif en cours, les 20 tests `.rack2` et le statut réel de `MULTI-01`. Les chiffres **18/20** du chantier précédent et **78 ciblés** rapportés pour MULTI-01 concernent **des moments/suites distincts**, pas un résultat global de la suite courante.
3. Les fonctions encore **à concevoir ou à démontrer** (scanner les plugins, résoudre les doublons AU/VST3, enrichir via Internet, insertion native en lot, édition des groupes DL natifs, opérations LPC sur bandes d'EQ, repères GUI, etc.) **ne doivent pas être déclarées développées** au seul motif qu'elles figurent dans la Vision.
4. Ne pas casser LPC/F6, les routages existants, le modèle commun du constructeur, les données et licences historiques ; **ne jamais modifier un `.rack2` original**. Aucun commit/push sans consentement spécifique.
5. Les noms publics sont **L-Prep** et **LPC**. L'ancien terme PluginLib reste, si utile, le nom de la **bibliothèque de plugins**, sans faire revivre un produit de catalogue global autonome. Les anciens noms techniques doivent être migrés seulement après contrôle des dépendances.
