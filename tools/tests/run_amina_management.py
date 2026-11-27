from pathlib import Path
import subprocess
import time
import uuid

root=Path(__file__).resolve().parents[2]
name='fixmit-amina-test-'+uuid.uuid4().hex[:10]
url='postgresql://postgres@127.0.0.1:5432/fixmit_amina_test'
subprocess.run(['docker','run','--rm','-d','--network','none','--cpus=1','--memory=256m','--name',name,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB=fixmit_amina_test','postgres:16-alpine'],check=True,stdout=subprocess.DEVNULL)
try:
    for _ in range(60):
        if subprocess.run(['docker','exec',name,'pg_isready','-U','postgres'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0: break
        time.sleep(.25)
    else: raise RuntimeError('Isolated PostgreSQL not ready')
    def run(*args):
        cmd=['docker','run','--rm','--init','--network=container:'+name,'--cpus=2','--memory=8g','--memory-swap=8g','--pids-limit=512',
             '-e','CI=1','-e','HUSKY=0','-e','NODE_OPTIONS=--max-old-space-size=6144',
             '-e','DATABASE_URL='+url,'-e','DATABASE_DIRECT_URL='+url,'-e','FIXMIT_AMINA_TEST_DB=1','-e','VITEST_MODE=integration',
             '-v',str(root)+':/workspace','-v','/opt/workspaces/fixmit-cache/yarn:/workspace/.yarn/cache',
             '-w','/workspace','node:20','sh','-c','corepack enable; exec node .yarn/releases/yarn-4.12.0.cjs "$@"','--',*args]
        subprocess.run(cmd,check=True)
    run('prisma','db','push','--skip-generate')
    for migration in ['20261127180000_amina_manual_requests']:
        sql=(root/'packages/prisma/migrations'/migration/'migration.sql').read_text()
        subprocess.run(['docker','exec','-i',name,'psql','-U','postgres','-d','fixmit_amina_test','-v','ON_ERROR_STOP=1'],input=sql,text=True,check=True)
    run('vitest','run','apps/web/lib/amina-management.integration-test.ts','--maxWorkers=1')
finally:
    subprocess.run(['docker','rm','-f',name],stdout=subprocess.DEVNULL,check=True)
