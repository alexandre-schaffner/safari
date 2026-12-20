create table if not exists catalog (
 agency text references agencies, id uuid, kind text not null, data jsonb not null,
 primary key(agency,id),unique(agency,kind,id)
);
create table if not exists client_numbers (
 agency text,client uuid, last_quote int not null, primary key(agency,client),
 foreign key(agency,client) references clients on delete cascade
);
create unique index if not exists quotation_reference on versions(agency,(data->>'reference')) where v=1;
