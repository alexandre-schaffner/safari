create table if not exists agencies(id text primary key, seq integer not null default 2550);
create table if not exists clients(agency text references agencies,id uuid, data jsonb not null, primary key(agency,id));
create table if not exists suppliers(agency text references agencies,id uuid,data jsonb not null,primary key(agency,id));
create table if not exists contracts(agency text,id uuid,supplier uuid not null,data jsonb not null,primary key(agency,id),foreign key(agency,supplier) references suppliers);
create table if not exists quotes(agency text,code int,client uuid not null,primary key(agency,code),foreign key(agency,client) references clients);
create table if not exists versions(agency text,code int,v int,created timestamptz default now(),data jsonb not null,primary key(agency,code,v),foreign key(agency,code) references quotes);
create table if not exists used_rates(agency text,code int,v int,contract uuid,primary key(agency,code,v,contract),foreign key(agency,code,v) references versions,foreign key(agency,contract) references contracts);
create unique index if not exists client_code on clients(agency,(data->>'ref'));
