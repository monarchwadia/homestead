# store

Applications live as folders inside Homestead's own data folder (`apps/` under
the Electron user-data path). Keeping them as plain folders on disk means a
user can copy one out or bring one in without a special export format.

## app_list

`listApps` reads every application folder under Homestead's data folder and
returns each one's manifest, sorted by name. A folder without a valid manifest
is ignored.

## app_create

`createApp` takes a name and creates a new application folder containing a
manifest and a starter `index.html`. It rejects an empty name and derives a
unique, filesystem-safe id from the name. It returns the new application record.
