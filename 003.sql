create table if not exists departures (
 agency text, code int, v int, start date, series text, dossier uuid, snapshot jsonb,
 cancelled boolean not null default false,
 primary key(agency,code,v,start),
 foreign key(agency,code,v) references versions,
 unique(agency,dossier),
 check ((dossier is null) = (snapshot is null))
);
create table if not exists external_tours (
 agency text, reference text, client uuid, data jsonb not null,
 primary key(agency,reference), foreign key(agency,client) references clients
);
create unique index if not exists currency_iso on catalog(agency,upper(data->>'iso')) where kind='currencies';
