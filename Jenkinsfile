pipeline {
    agent any
    options {
        disableConcurrentBuilds()
        timeout(time: 45, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '15'))
    }
    stages {
        stage('Validate Compose') {
            steps {
                script {
                    if (isUnix()) {
                        sh 'docker compose config --quiet'
                    } else {
                        bat 'docker compose config --quiet'
                    }
                }
            }
        }
        stage('Build local image') {
            steps {
                script {
                    if (isUnix()) {
                        sh 'docker compose build preview'
                    } else {
                        bat 'docker compose build preview'
                    }
                }
            }
        }
    }
}
