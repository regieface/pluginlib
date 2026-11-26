# L-Prep et LPC — règles de travail et de passation

## 1. Organisation

- **L-Prep** prépare des sessions LiveProfessor hors ligne, avec import et export manuels de fichiers `.rack2`.
- **LPC** contrôle LiveProfessor en direct. Son développement est prioritaire dans le dépôt indépendant `regieface/lpc` (`~/Documents/LPC`), avec sa propre documentation.
- **L-Prep est en pause** dans `regieface/pluginlib`. Attendre une décision explicite de reprise avant de relancer le développement ou les expérimentations LP27. Les fonctions incomplètes restent consignées dans STATE.
- [VISION](L-PREP-VISION.md) consigne les décisions fonctionnelles et ergonomiques.
- [STATE](L-PREP-STATE.md) consigne les développements réalisés, les preuves, les bugs et le point de reprise.
- **WORKFLOW** formalise la collaboration, la sécurité et la continuité. Les consignes techniques du dépôt s’appliquent à chaque intervention. [AGENTS.md](../AGENTS.md)

## 2. Autonomie

- Avancer en autonomie sur les tâches validées et régler les décisions techniques mineures dans le périmètre convenu.
- Demander une validation pour un choix fonctionnel important, un changement d’architecture ou une action à risque. Réutiliser les autorisations déjà accordées dans leur périmètre.
- Pour une tâche de conception seule, modifier le code uniquement sur demande explicite.

## 3. Temps et interventions

- Choisir la méthode qui réduit le temps total, les échanges et les interventions utilisateur. Comparer le coût d’une automatisation complexe à celui d’un geste manuel simple. Une intervention manuelle de trente secondes peut être préférable à plusieurs tentatives d’automatisation infructueuses.
- Regrouper les tâches liées en lots autonomes. Éviter les expériences répétitives, les vérifications redondantes, les confirmations inutiles et les rapports sans information nouvelle.
- En cas de blocage, terminer le travail indépendant et indiquer le geste le plus court et le plus sûr qui débloque la suite.
- Maximiser le résultat utilisateur vérifiable par crédit consommé : viser un jalon fonctionnel complet plutôt qu’une succession de micro-corrections, et ne produire un bilan qu’à un jalon significatif.
- Réutiliser d’abord les fixtures, témoins, empreintes et validations existants. Privilégier les tests Node déterministes pour les changements internes ; réserver Brave et LiveProfessor aux parcours significatifs et aux nouvelles opérations natives risquées.
- Distinguer une panne de contrôle graphique d’une limite du produit. Après un échec persistant de l’accès graphique, arrêter les tentatives répétées, conserver l’état et poursuivre un lot indépendant ou reporter la recette.
- Ne pas créer d’infrastructure d’automatisation uniquement pour contourner une panne graphique ponctuelle. Une fonction avancée non indispensable à la première V1 utilisable ne bloque pas les fonctions essentielles déjà validées ; sa limite est documentée sans élargir silencieusement le périmètre.

## 4. Protection du travail

- Vérifier Git avant la première modification et préserver le travail local préexistant. Obtenir l’autorisation explicite avant tout commit ou push.
- Conserver les archives privées transmises par des tiers hors du dépôt et de toute publication. La passation peut consigner les observations utiles sans reproduire les éléments privés.
- Utiliser des copies isolées, sous des noms neufs sans écrasement, pour les expériences et les exports. Préserver les originaux `.rack2`, les témoins, les états non enregistrés, les routages et les configurations validées.
- Appliquer les garde-fous existants. Une session active ou un réglage utilisé en direct exige une vérification de son périmètre avant intervention.
- Clore une fonctionnalité après les vérifications appropriées à son risque et à son périmètre. À la fin du lot, contrôler le diff ciblé et exécuter `git diff --check`.

## 5. Traçabilité

- Indiquer pour chaque résultat s’il s’agit d’une proposition, d’une décision validée, d’un développement réalisé, d’un test automatique ou d’une validation dans LiveProfessor. Préciser le périmètre observé et les limites.
- Actualiser VISION au fil des décisions validées et STATE au fil des preuves et des reprises. Conserver un historique succinct des décisions remplacées ou abandonnées.
- Signaler les divergences entre documents, mémoire, historique et code. Vérifier les faits techniques dans le dépôt et les preuves disponibles. En cas de contradiction fonctionnelle persistante, demander l’arbitrage nécessaire.

## 6. Indicateurs

Les sept notes sur 100 sont tenues dans STATE et affichées lors des bilans de développement.

1. Continuité LiveProfessor / `.rack2`
2. LPC — Contrôleur LiveProfessor
3. Constructeur L-Prep
4. Bibliothèque personnelle
5. Import iLok
6. Familles de chaînes
7. Création et opérations groupées

Présenter la moyenne arithmétique des sept notes et l’estimation absolue de réalisation V1 comme deux mesures distinctes. Les scores évoluent selon les progrès vérifiés. Une expérimentation non intégrée ne justifie pas à elle seule une hausse. Les échanges courts se limitent aux indicateurs utiles.

## 7. Communication

- S’adresser à l’utilisateur selon sa préférence, « Mon Seigneur Legrand ».
- Pour un courrier destiné à un interlocuteur anglophone, fournir la version anglaise prête à envoyer et sa traduction française. Obtenir l’autorisation explicite avant l’envoi.
- Donner des consignes directement réutilisables dans Codex, courtes et complètes. Réutiliser les informations déjà fournies.
- À la fin d’un lot, prévenir l’utilisateur par un message distinct dans l’interface lorsqu’il est possible de le faire.

## 8. Passation

Avant une nouvelle conversation, vérifier que VISION, STATE et WORKFLOW permettent une reprise précise. STATE doit donner les éléments suivants.

- Dernier état technique vérifié et travaux en cours.
- Branche et commit de référence, modifications Git locales, y compris les fichiers non suivis pertinents.
- Tests réussis, vérifications non réalisées et blocages.
- Prochaine action précise et décisions en attente.
- Sept indicateurs et deux mesures globales.

Au début d’une conversation, consulter les trois références, vérifier leur actualité avec Git et le code pertinent, puis reprendre les décisions déjà validées. Signaler explicitement toute référence inaccessible.

## 9. Priorités et dépendances

- Adapter les lots aux priorités actuelles et aux quotas disponibles. Poursuivre les chantiers indépendants pendant qu’une expérimentation est bloquée.
- Indiquer si une solution est expérimentale, intégrée ou validée. Maintenir les recherches stratégiques ouvertes jusqu’à décision explicite.
- Traiter les retours externes, notamment ceux d’Audioström, à partir de leur contenu effectivement reçu.
