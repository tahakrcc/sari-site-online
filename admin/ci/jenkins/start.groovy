import jenkins.model.Jenkins
import hudson.security.HudsonPrivateSecurityRealm
import hudson.security.FullControlOnceLoggedInAuthorizationStrategy
import org.jenkinsci.plugins.workflow.job.WorkflowJob
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition

def app = Jenkins.get()
def realm = new HudsonPrivateSecurityRealm(false)
realm.createAccount("runner", UUID.randomUUID().toString())
app.setSecurityRealm(realm)
def auth = new FullControlOnceLoggedInAuthorizationStrategy()
auth.setAllowAnonymousRead(false)
app.setAuthorizationStrategy(auth)
app.setNumExecutors(1)
app.setSlaveAgentPort(-1)
app.save()
def root = new File(System.getenv("PANEL_ROOT"))
def job = app.createProject(WorkflowJob, "Sari-Araba")
job.setDefinition(new CpsFlowDefinition(new File(root,"admin/Jenkinsfile").getText("UTF-8"), true))
job.setConcurrentBuild(false)
job.save()
def count = Integer.parseInt(System.getenv("PANEL_RUNS"))
Thread.start {
    try {
        for (int n=1;n<=count;n++) {
            def run = job.scheduleBuild2(0).get()
            def output = new File(root, "evidence/"+n)
            output.mkdirs()
            new File(output, "jenkins.log").text = run.getLog(3000).join("\n")
            new File(output, "result.txt").text = run.toString() + " " + run.getResult()
            for (name in ["generation.json","agent.json","AiGeneratedTest.java","report.html","deploy-health.json","coverage-gaps.json","vitest.xml"]) {
                def src = new File(root, "admin/backend/target/"+name)
                if (src.isFile()) new File(output, name).bytes = src.bytes
            }
            if (run.getResult().toString() != "SUCCESS") throw new Exception("Jenkins build failed")
        }
        new File(root,"success").text = "OK"
    } catch (Throwable error) {
        new File(root,"failed").text = error.toString()
    }
}
